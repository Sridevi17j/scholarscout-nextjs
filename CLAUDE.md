# ScholarScout (Next.js)

A scholarship agent for engineering students in Tamil Nadu. A student types their admission number; the agent
reads their record from MongoDB (through MCP), searches trusted scholarship sites (Tavily), checks every rule in
plain TypeScript, and emails them the scholarships they qualify for (Gmail). Read `spec.md` for what to build and
the API contract, and `plan.md` for who does what.

@AGENTS.md

## Stack
- Next.js 16 App Router, TypeScript (strict), Tailwind CSS v4. Cache Components is on (`next.config.ts`).
- MongoDB Atlas (`mongodb` driver), database `scholarscout` (`MONGODB_DB`), collections `students`, `scholarships`, `scholarship_emails`.
- MCP: `@modelcontextprotocol/sdk`. LLM: Groq first, NVIDIA (`build.nvidia.com`) as backup, both through the `openai` SDK (OpenAI-compatible APIs).
- Web search: `@tavily/core`. Email: `nodemailer` over Gmail SMTP with an App Password.
- Deployed on Vercel. Every route is a serverless function, so nothing may rely on a long-lived process or the local disk.

## Folder ownership
| Side | Owns | Never edits |
|---|---|---|
| **Frontend** | `app/page.tsx`, `app/layout.tsx`, `app/globals.css`, `components/` | `app/api/`, `lib/` |
| **Backend** | `app/api/`, `lib/`, `scripts/`, `data/` | `app/page.tsx`, `components/` |

- **Never edit the other side's folders.** If you need something from the other side, change `spec.md` first and say so in the PR.
- `lib/types.ts` is the shared contract. The backend owns it; the frontend imports types from it (`import type`) and never imports runtime code from `lib/`.
- `spec.md` is where the two sides meet. If code and spec disagree, the spec wins until the spec is changed.

## Coding rules
- TypeScript strict, no `any` unless there is a comment saying why.
- Secrets only from `process.env`, never in code, never sent to the browser. `.env.local` is git-ignored.
- Route Handlers: no `runtime`/`dynamic` exports (Cache Components rejects them). Use `await connection()` from `next/server` in a `GET` that must run at request time. Set `maxDuration` on long routes.
- Eligibility is decided by code (`lib/eligibility.ts`), never by the LLM.
- Guardrails live in `lib/guardrails.ts`; don't bypass them from a tool.
- Keep files small and commented in plain English: this repo is used to teach.
- Before you push: `npm run lint` and `npm run build` must pass.

## Why MCP runs in-process (Vercel)
The Python version started `students_mcp.py` as a subprocess and talked to it over stdio. Serverless functions
can't keep a child process alive between requests, so here the same MCP server (`lib/students-mcp.ts`) is used two ways:
1. **In-process** by the agent: `lib/mcp-client.ts` links an MCP `Client` and the server with `InMemoryTransport`.
   It is still real MCP (initialize, `tools/list`, `tools/call`), the agent gets its DB tools from `tools/list`,
   but it runs inside the same function call, with no extra deployment and no cold start.
2. **Over HTTP** at `/api/mcp` (Streamable HTTP, stateless, JSON responses) so Claude Desktop, Cursor or any MCP
   client can use the same tools. It is off unless `MCP_AUTH_TOKEN` is set and requires `Authorization: Bearer <token>`.

## Commands
```bash
npm install
npm run seed                 # load 15 students + 6 scholarships into MongoDB (reads .env.local)
npm run seed -- --my-email you@gmail.com
npm run seed -- --reset-memory
npm run dev                  # http://localhost:3000
npm run build && npm run lint
```
