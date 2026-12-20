// The brain: an LLM on NVIDIA (build.nvidia.com), through its OpenAI-compatible API.
// NVIDIA_MODEL can list several models, comma-separated: if one fails (rate limit, outage, retired), the next one answers.
// NVIDIA retires models regularly. If every model fails with 404/410, pick current ones on build.nvidia.com
// (filter: "Free Endpoint" + "Function Calling") and set NVIDIA_MODEL; no code change needed.
import OpenAI from "openai";
import type { ChatCompletion, ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";

export const NVIDIA_BASE_URL = process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1";

// Checked on build.nvidia.com in Dec 2026: free endpoints with function calling.
export const DEFAULT_MODELS = "moonshotai/kimi-k3.1-pro,z-ai/glm-5.3-flash,nvidia/nemotron-3-ultra-550b-a55b";

export function llmModels(): string[] {
  return (process.env.NVIDIA_MODEL || DEFAULT_MODELS)
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
}

export const hasLlm = () => Boolean(process.env.NVIDIA_API_KEY);

let client: OpenAI | null = null;
function getClient() {
  if (!process.env.NVIDIA_API_KEY) throw new Error("NVIDIA_API_KEY is not set. Get one at build.nvidia.com.");
  client ??= new OpenAI({ apiKey: process.env.NVIDIA_API_KEY, baseURL: NVIDIA_BASE_URL, timeout: 60_000, maxRetries: 1 });
  return client;
}

// Models that answered 404/410 (gone or unknown) are skipped for the rest of this server instance's life.
const gone = new Set<string>();

function short(e: unknown): string {
  if (e instanceof OpenAI.APIError) {
    const detail = (e.error as { detail?: string; message?: string } | undefined)?.detail || e.message;
    return `${e.status ?? ""} ${detail}`.trim().slice(0, 300);
  }
  return (e instanceof Error ? e.message : String(e)).slice(0, 300);
}

/** One chat call with automatic fallback to the next model. Returns the completion and the model that answered. */
export async function chat(
  params: Omit<ChatCompletionCreateParamsNonStreaming, "model">,
  preferred?: string,
): Promise<{ completion: ChatCompletion; model: string }> {
  const models = llmModels();
  let order = preferred && models.includes(preferred) ? [preferred, ...models.filter((m) => m !== preferred)] : models;
  if (order.some((m) => !gone.has(m))) order = order.filter((m) => !gone.has(m));
  const failures: string[] = [];
  for (const model of order) {
    try {
      const completion = await getClient().chat.completions.create({ ...params, model });
      return { completion, model };
    } catch (e) {
      if (e instanceof OpenAI.APIError && (e.status === 404 || e.status === 410)) gone.add(model);
      failures.push(`${model}: ${short(e)}`);
      console.warn(`[llm] ${model} failed, trying the next one:`, short(e));
    }
  }
  const hint = failures.some((f) => /\b(404|410)\b/.test(f))
    ? " Some models are retired or unknown: set NVIDIA_MODEL to current models from build.nvidia.com."
    : "";
  throw new Error(`Every NVIDIA model failed. ${failures.join(" | ")}${hint}`);
}
