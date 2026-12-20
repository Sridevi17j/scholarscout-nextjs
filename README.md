# ScholarScout (Next.js + Vercel)

A scholarship agent for engineering students in Tamil Nadu. A student types their **admission number**; the agent reads
their record from **MongoDB (through MCP)**, **searches trusted scholarship sites**, **checks every rule in code**, and
**emails** them the scholarships they qualify for and can still apply to.

```
 Admission no ──► 🍃 MongoDB (MCP) ──► 🔎 Web search ──► ⚖️ Check rules ──► 📬 Email
                  who is this student?  what's open now?   (plain code)      only what passed
```

This is the Next.js rebuild of the Python/LangChain version, following the 6-step coding-agent workflow:
`CLAUDE.md` (how + who owns which folder), `spec.md` (what + the API contract), `plan.md` (who does what).

## Files
| Path | What's inside |
|---|---|
| `app/page.tsx`, `components/` | Frontend: form, live progress, result cards, "Behind the scenes" timeline |
| `app/api/find/route.ts` | `POST /api/find`: runs the agent, streams every step as server-sent events |
| `app/api/config/route.ts` | `GET /api/config`: what is connected |
| `app/api/mcp/route.ts` | `/api/mcp`: the students-db MCP server over HTTP (optional) |
| `lib/agent.ts` | The agent loop: system prompt, tool calling, guardrails |
| `lib/students-mcp.ts` | Our MCP server in front of MongoDB: `get_student`, `get_saved_scholarships`, `save_scholarship`, `record_emailed` |
| `lib/mcp-client.ts` | The agent's MCP client (in-memory transport) |
| `lib/tools.ts` | `search_web`, `read_page` (Tavily), `check_eligibility`, `send_email` (Gmail) |
| `lib/eligibility.ts` | Plain code that compares rules with the student |
| `lib/guardrails.ts` | Input, cost and email guardrails |
| `lib/llm.ts` | NVIDIA LLM client with model fallback |
| `scripts/seed.mjs`, `data/` | 15 demo students and 6 real scholarships |

## Why MCP runs in-process
The Python agent started `students_mcp.py` as a subprocess over stdio. A Vercel function can't keep a child process
alive, so here the agent connects to the **same MCP server inside the same function**, with the MCP SDK's
`InMemoryTransport`. It is still real MCP: the agent discovers its DB tools with `tools/list` and calls them with
`tools/call`. No second service to deploy, no cold start, no extra network hop.
The same server is also exposed at `/api/mcp` (Streamable HTTP, stateless), so any MCP client can use it; see below.

## Run locally
```bash
npm install
cp .env.example .env.local     # fill in MONGODB_URI and NVIDIA_API_KEY at least
npm run seed                   # loads 15 students + 6 scholarships into scholarscout
npm run seed -- --my-email you@gmail.com   # 23CSE001 (Priya) now emails you
npm run dev                    # http://localhost:3000
```
No Atlas yet? `docker run -d -p 27017:27017 mongo:8` and `MONGODB_URI=mongodb://localhost:27017`.

Before each demo: `npm run seed -- --reset-memory` so the email goes out again.

## Deploy on Vercel
1. vercel.com -> Add New -> Project -> import this repo (framework: Next.js, no settings to change).
2. Settings -> Environment Variables (Production + Preview):

| Name | Required | Value |
|---|---|---|
| `MONGODB_URI` | yes | Atlas connection string. Atlas Network Access must allow `0.0.0.0/0` (Vercel IPs change). |
| `MONGODB_DB` | no | `scholarscout` (default) |
| `NVIDIA_API_KEY` | yes | from build.nvidia.com |
| `NVIDIA_MODEL` | no | default `moonshotai/kimi-k3.1-pro,z-ai/glm-5.3-flash,nvidia/nemotron-3-ultra-550b-a55b` |
| `TAVILY_API_KEY` | no | live web search; without it, saved scholarships only |
| `SEND_EMAILS` | no | `false` = dry run (default), `true` = really send |
| `GMAIL_ADDRESS` | if sending | your Gmail |
| `GMAIL_APP_PASSWORD` | if sending | 16-letter App Password, spaces are fine |
| `MCP_AUTH_TOKEN` | no | turns on `/api/mcp` |

3. Deploy. Seed the Atlas database once from your laptop with `npm run seed` (same `MONGODB_URI`).
4. Open the site, try `23CSE001` and `22CSE009`. A run takes 30-90 s (`maxDuration` is 300 s).

## Use the MCP server from Claude Desktop / Cursor (optional)
Set `MCP_AUTH_TOKEN` on Vercel, then add a remote MCP server:
```json
{ "mcpServers": { "scholarscout": { "url": "https://YOUR-APP.vercel.app/api/mcp",
  "headers": { "Authorization": "Bearer YOUR_MCP_AUTH_TOKEN" } } } }
```
Ask it "show me student 23CSE001".

## Guardrails
- **Input:** the admission number must look like `23CSE001`, or the agent never starts (400).
- **Scope:** the agent can only read and email the student whose number was typed (the harness fixes the admission number).
- **Output, before `send_email`:** every link must have passed `check_eligibility` in this run, at most 6, none emailed before.
- **Cost:** at most 3 searches, 6 pages, 2 send attempts and 14 LLM steps per run.

## Demo (about 8 minutes)
1. Students miss scholarships: show the 15 students in Atlas.
2. Open `lib/students-mcp.ts`: an MCP server in about 60 lines.
3. Run `23CSE001`, flip **Behind the scenes**: the record, its own searches, the rule checks.
4. Open Gmail (with `SEND_EMAILS=true`): the email is there with reasons and links.
5. Run `23CSE001` again: nothing is emailed twice.
6. `22CSE009`: CGPA 9.6 but income Rs 12L. The agent checked, it didn't guess.

Who matches what: 23CSE001 Priya gets CSSS, Pragati and Pudhumai Penn; 23EEE015 Meena also gets Saksham (disability); 23CIV008 Vignesh gets Swanath; 22CSE009 Harini gets nothing.
