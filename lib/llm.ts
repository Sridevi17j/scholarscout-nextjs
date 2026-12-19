// The brain: an LLM on NVIDIA (build.nvidia.com), through its OpenAI-compatible API.
// NVIDIA_MODEL can list several models, comma-separated: if one fails (rate limit, outage), the next one answers.
import OpenAI from "openai";
import type { ChatCompletion, ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";

export const NVIDIA_BASE_URL = process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1";

export function llmModels(): string[] {
  return (process.env.NVIDIA_MODEL || "openai/gpt-oss-120b,meta/llama-3.3-70b-instruct")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
}

export const hasLlm = () => Boolean(process.env.NVIDIA_API_KEY);

let client: OpenAI | null = null;
function getClient() {
  if (!process.env.NVIDIA_API_KEY) throw new Error("NVIDIA_API_KEY is not set. Get one at build.nvidia.com.");
  client ??= new OpenAI({ apiKey: process.env.NVIDIA_API_KEY, baseURL: NVIDIA_BASE_URL, timeout: 45_000, maxRetries: 1 });
  return client;
}

/** One chat call with automatic fallback to the next model. Returns the completion and the model that answered. */
export async function chat(
  params: Omit<ChatCompletionCreateParamsNonStreaming, "model">,
  preferred?: string,
): Promise<{ completion: ChatCompletion; model: string }> {
  const models = llmModels();
  const order = preferred && models.includes(preferred) ? [preferred, ...models.filter((m) => m !== preferred)] : models;
  let lastError: unknown;
  for (const model of order) {
    try {
      const completion = await getClient().chat.completions.create({ ...params, model });
      return { completion, model };
    } catch (e) {
      lastError = e;
      console.warn(`[llm] ${model} failed, trying the next one:`, e instanceof Error ? e.message : e);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("All LLMs failed.");
}
