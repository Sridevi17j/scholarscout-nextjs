// The brain: an LLM through an OpenAI-compatible API. Groq goes first (fastest in our tests),
// NVIDIA (build.nvidia.com) is the backup. If one model fails (rate limit, timeout, retired), the next one answers.
//
// Tested 20 Dec 2026 with a real ScholarScout tool call:
//   groq   openai/gpt-oss-120b                        0.4 s  ✓
//   nvidia poolside/laguna-xs-2.1                      1.1 s  ✓
//   nvidia nvidia/nemotron-3.5-super-vl-120b-a12b      2.2 s  ✓
//   nvidia kimi-k3.1-pro, glm-5.3-flash ...            timed out after 60 s
// Providers retire models often: change GROQ_MODEL / NVIDIA_MODEL (comma-separated), no code change needed.
import OpenAI from "openai";
import type { ChatCompletion, ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";

type Provider = {
  name: "groq" | "nvidia";
  baseURL: string;
  keyVar: string;
  modelVar: string;
  defaults: string;
  timeoutMs: number; // how long one call may take before the next model is tried
  extra?: Record<string, unknown>; // provider-specific request fields
};

const PROVIDERS: Provider[] = [
  {
    name: "groq",
    baseURL: "https://api.groq.com/openai/v1",
    keyVar: "GROQ_API_KEY",
    modelVar: "GROQ_MODEL",
    defaults: "openai/gpt-oss-120b,openai/gpt-oss-20b", // each Groq model has its own 8,000 tokens/minute
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS || 20_000),
    // gpt-oss thinks before it answers; "low" keeps those tokens (and the free-tier token budget) small.
    extra: { reasoning_effort: "low" },
  },
  {
    name: "nvidia",
    baseURL: process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1",
    keyVar: "NVIDIA_API_KEY",
    modelVar: "NVIDIA_MODEL",
    defaults: "poolside/laguna-xs-2.1,nvidia/nemotron-3.5-super-vl-120b-a12b",
    timeoutMs: Number(process.env.NVIDIA_TIMEOUT_MS || 45_000), // free NVIDIA endpoints are slower with long prompts
  },
];

/**
 * Groq's free tier allows 8,000 tokens per minute (TPM) per model, and each request counts its prompt PLUS max_tokens.
 * So we cap the answer length, and when a model is rate limited the next model answers (see coolUntil below).
 */
const MAX_TOKENS = Number(process.env.LLM_MAX_TOKENS || 1500);
const MAX_WAIT_MS = 30_000;

export type LlmEntry = { provider: Provider["name"]; model: string; label: string };

/** Every model we may try, in order. Only providers with a key are used. */
export function llmModels(): LlmEntry[] {
  return PROVIDERS.filter((p) => process.env[p.keyVar]).flatMap((p) =>
    (process.env[p.modelVar] || p.defaults)
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean)
      .map((model) => ({ provider: p.name, model, label: `${p.name}:${model}` })),
  );
}

export const hasLlm = () => PROVIDERS.some((p) => Boolean(process.env[p.keyVar]));

const clients = new Map<string, OpenAI>();
function clientFor(name: Provider["name"]): OpenAI {
  const p = PROVIDERS.find((x) => x.name === name)!;
  let c = clients.get(name);
  if (!c) {
    c = new OpenAI({ apiKey: process.env[p.keyVar], baseURL: p.baseURL, timeout: p.timeoutMs, maxRetries: 0 });
    clients.set(name, c);
  }
  return c;
}

// Models that answered 404/410 (gone or unknown) are skipped for the rest of this server instance's life.
const gone = new Set<string>();

function short(e: unknown): string {
  if (e instanceof OpenAI.APIError) {
    const body = e.error as { detail?: string; message?: string } | undefined;
    return `${e.status ?? ""} ${body?.detail || body?.message || e.message}`.trim().slice(0, 300);
  }
  return (e instanceof Error ? e.message : String(e)).slice(0, 300);
}

/** Seconds to wait from a 429 ("Please try again in 12.5s" or a retry-after header), or null. */
function retryAfterMs(e: unknown): number | null {
  if (!(e instanceof OpenAI.APIError) || e.status !== 429) return null;
  const header = Number(e.headers?.get?.("retry-after"));
  if (header > 0) return header * 1000;
  const m = /try again in ([\d.]+)\s*s/i.exec(e.message);
  return m ? Number(m[1]) * 1000 : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));


// Groq's free tier answers 429 "try again in 24 s" once the minute's tokens are used up. Instead of waiting,
// we park that model until then and let the next model (another Groq model or NVIDIA) answer this step.
const coolUntil = new Map<string, number>();

/**
 * One chat call with automatic fallback to the next model. Returns the completion and the model that answered.
 * Only when EVERY model is rate limited do we wait (up to 30 s), and never past `deadline` (ms timestamp).
 */
export async function chat(
  params: Omit<ChatCompletionCreateParamsNonStreaming, "model">,
  preferred?: string,
  deadline = Date.now() + 240_000,
  onWait?: (label: string, ms: number) => void,
): Promise<{ completion: ChatCompletion; model: string }> {
  const all = llmModels();
  if (!all.length) throw new Error("No LLM key is set. Add GROQ_API_KEY (console.groq.com) or NVIDIA_API_KEY (build.nvidia.com).");
  const first = all.find((m) => m.label === preferred || m.model === preferred);
  let order = first ? [first, ...all.filter((m) => m !== first)] : all;
  if (order.some((m) => !gone.has(m.label))) order = order.filter((m) => !gone.has(m.label));
  const failures = new Map<string, string>();

  for (let round = 0; round < 4; round++) {
    let tried = 0;
    for (const m of order) {
      if ((coolUntil.get(m.label) ?? 0) > Date.now()) continue; // still rate limited
      if (failures.has(m.label) && !retryable(failures.get(m.label)!)) continue; // failed for good this step
      const p = PROVIDERS.find((x) => x.name === m.provider)!;
      tried++;
      try {
        const completion = await clientFor(m.provider).chat.completions.create({
          ...params,
          max_tokens: MAX_TOKENS,
          ...(p.extra ?? {}),
          model: m.model,
        } as ChatCompletionCreateParamsNonStreaming);
        return { completion, model: m.label };
      } catch (e) {
        const wait = retryAfterMs(e);
        if (wait !== null) coolUntil.set(m.label, Date.now() + wait + 250);
        if (e instanceof OpenAI.APIError && (e.status === 404 || e.status === 410)) gone.add(m.label);
        failures.set(m.label, short(e));
        console.warn(`[llm] ${m.label} failed, trying the next one:`, short(e));
      }
    }
    // Nothing answered. If some models are only cooling down, wait for the first one (if there is time).
    const cooling = order.map((m) => (coolUntil.get(m.label) ?? 0) - Date.now()).filter((ms) => ms > 0);
    if (!cooling.length && tried === 0) break;
    if (!cooling.length) break;
    const wait = Math.min(...cooling);
    if (wait > MAX_WAIT_MS || Date.now() + wait + 20_000 > deadline) break;
    console.warn(`[llm] every model is rate limited, waiting ${Math.ceil(wait / 1000)} s`);
    onWait?.("all models", wait);
    await sleep(wait);
  }
  const list = [...failures].map(([k, v]) => `${k}: ${v}`);
  const hint = list.some((f) => /: (404|410)\b/.test(f))
    ? " Some models are retired or unknown: set GROQ_MODEL / NVIDIA_MODEL to current models."
    : "";
  throw new Error(`Every LLM failed. ${list.join(" | ")}${hint}`);
}

/** Rate limits are worth another try after a wait; 4xx errors like 400/404/410/413 are not. */
function retryable(msg: string): boolean {
  return /^429\b/.test(msg) || /timed out|502|503|504|Connection/i.test(msg);
}
