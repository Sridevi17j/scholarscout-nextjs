// GET /api/config -> what is connected (no secrets, only true/false and model names)
import { connection } from "next/server";
import { hasDb } from "@/lib/db";
import { hasLlm, llmModels } from "@/lib/llm";
import { hasSearch, sendEmailsEnabled } from "@/lib/tools";
import type { AppConfig } from "@/lib/types";


export async function GET() {
  await connection(); // read env vars at request time, not at build time
  const config: AppConfig = {
    db: hasDb(),
    search: hasSearch() ? "live" : "off",
    email: sendEmailsEnabled() ? "gmail" : "dry-run",
    llm: { provider: "nvidia", models: llmModels(), ready: hasLlm() },
    mcp_endpoint: Boolean(process.env.MCP_AUTH_TOKEN),
  };
  return Response.json(config);
}
