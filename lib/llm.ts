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

type Provider = { name: "groq" | "nvidia"; baseURL: string; keyVar: string; modelVar: string; defaults: string };

const PROVIDERS: Provider[] = [
  { name: "groq", baseURL: "https://api.groq.com/openai/v1", keyVar: "GROQ_API_KEY", modelVar: "GROQ_MODEL", defaults: "openai/gpt-oss-120b" },
  {
    name: "nvidia",
    baseURL: process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1",
    keyVar: "NVIDIA_API_KEY",
    modelVar: "NVIDIA_MODEL",
    defaults: "poolside/laguna-xs-2.1,nvidia/nemotron-3.5-super-vl-120b-a12b",
  },
];

/** Each model gets this long before we move on to the next one. */
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 20_000);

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
    c = new OpenAI({ apiKey: process.env[p.keyVar], baseURL: p.baseURL, timeout: TIMEOUT_MS, maxRetries: 0 });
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

/** One chat call with automatic fallback to the next model. Returns the completion and the model that answered. */
export async function chat(
  params: Omit<ChatCompletionCreateParamsNonStreaming, "model">,
  preferred?: string,
): Promise<{ completion: ChatCompletion; model: string }> {
  const all = llmModels();
  if (!all.length) throw new Error("No LLM key is set. Add GROQ_API_KEY (console.groq.com) or NVIDIA_API_KEY (build.nvidia.com).");
  const first = all.find((m) => m.label === preferred || m.model === preferred);
  let order = first ? [first, ...all.filter((m) => m !== first)] : all;
  if (order.some((m) => !gone.has(m.label))) order = order.filter((m) => !gone.has(m.label));
  const failures: string[] = [];
  for (const m of order) {
    try {
      const completion = await clientFor(m.provider).chat.completions.create({ ...params, model: m.model });
      return { completion, model: m.label };
    } catch (e) {
      if (e instanceof OpenAI.APIError && (e.status === 404 || e.status === 410)) gone.add(m.label);
      failures.push(`${m.label}: ${short(e)}`);
      console.warn(`[llm] ${m.label} failed, trying the next one:`, short(e));
    }
  }
  const hint = failures.some((f) => /: (404|410)\b/.test(f))
    ? " Some models are retired or unknown: set GROQ_MODEL / NVIDIA_MODEL to current models."
    : "";
  throw new Error(`Every LLM failed. ${failures.join(" | ")}${hint}`);
}
