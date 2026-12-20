// POST /api/find  { admission_no, model? }  ->  text/event-stream of AgentEvent (see spec.md)
import { runAgent } from "@/lib/agent";
import { hasDb } from "@/lib/db";
import { ADMISSION_NO } from "@/lib/guardrails";
import { hasLlm } from "@/lib/llm";
import type { AgentEvent } from "@/lib/types";

export const maxDuration = 300; // seconds (the Vercel Hobby maximum); a full run is usually 30-90 s

export async function POST(req: Request) {
  let body: { admission_no?: unknown; model?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Send JSON: { \"admission_no\": \"23CSE001\" }" }, { status: 400 });
  }
  const adm = String(body.admission_no ?? "").trim().toUpperCase();
  if (!ADMISSION_NO.test(adm)) {
    // INPUT guardrail: the agent never starts
    return Response.json({ error: "That does not look like an admission number (e.g. 23CSE001)." }, { status: 400 });
  }
  if (!hasDb() || !hasLlm()) {
    const missing = [!hasDb() && "MONGODB_URI", !hasLlm() && "GROQ_API_KEY or NVIDIA_API_KEY"].filter(Boolean).join(", ");
    return Response.json({ error: `Server is missing ${missing}. Add it to .env.local or the Vercel env vars.` }, { status: 503 });
  }
  const model = typeof body.model === "string" ? body.model : undefined;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: AgentEvent) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      try {
        await runAgent(adm, send, model);
      } catch (e) {
        console.error("[find]", e);
        send({ type: "error", message: e instanceof Error ? e.message : String(e) });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}
