# ScholarScout (Next.js): Plan

## Goal
Every engineering student in Tamil Nadu gets the scholarships they qualify for, by typing only their admission number.

## Users
Students (type an admission number, read the result, get an email). The college/instructor seeds the database and runs the demo.

## Decisions
- Next.js App Router + TypeScript + Tailwind, deployed on Vercel; one repo, frontend and backend together.
- MongoDB Atlas for students, scholarships and memory. MCP server in-process (works on serverless) and also at `/api/mcp`.
- LLM: Groq first (fastest), NVIDIA as backup; both free and OpenAI-compatible; model list with fallback.
- Plain code decides eligibility; the LLM only reads rules off pages and writes the email.
- Dry run by default (`SEND_EMAILS=false`).

## Out of scope
Login, admin pages, editing students in the UI, applying on the student's behalf, payments, non-Tamil Nadu rules.

## Open questions
- LLM: tested 20 Dec 2026 with a real tool call. Groq `openai/gpt-oss-120b` 0.4 s; NVIDIA `poolside/laguna-xs-2.1` 1.1 s and `nvidia/nemotron-3.5-super-vl-120b-a12b` 2.2 s; NVIDIA kimi-k3.1-pro and glm-5.3-flash timed out; Gemini free tier not available on the key's project. Decision: Groq first, NVIDIA backup, 20 s per model.
- Vercel Hobby time limit: a run is 30-90 s; `maxDuration` is 300 s.

## Task 0: Scaffold (Planner) ✅
- [x] `create-next-app` (App Router, TS, Tailwind), folders `components/`, `app/api/`, `lib/`
- [x] `CLAUDE.md`, `components/CLAUDE.md`, `app/api/CLAUDE.md`, `spec.md`, `plan.md`, `.env.example`
- [x] `npm run build` passes, initial commit, push to GitHub, connect Vercel

## Backend tasks (branch `feature/backend`) ✅
- [x] B1 `lib/db.ts` cached MongoDB client; `scripts/seed.mjs` + `data/*.json`
- [x] B2 `lib/students-mcp.ts` MCP server (4 tools) + `lib/mcp-client.ts` in-memory client
- [x] B3 `lib/tools.ts` `search_web`, `read_page` (Tavily, trusted sites), `send_email` (Gmail / dry run)
- [x] B4 `lib/eligibility.ts` rule checks with ✓/✗ reasons
- [x] B5 `lib/guardrails.ts` input, cost and email guardrails
- [x] B6 `lib/llm.ts` Groq + NVIDIA client with fallback; `lib/agent.ts` the tool-calling loop
- [x] B7 `GET /api/config`, `POST /api/find` (SSE), `/api/mcp`

## Frontend tasks (branch `feature/frontend`) ✅
- [x] F1 Hero with admission number form, input check and demo chips
- [x] F2 Trust strip + status badges from `/api/config`
- [x] F3 Working state: 4 friendly stages driven by the SSE events
- [x] F4 Result cards (amount, days left, why you qualify, apply link), nothing-matched, not-found and error states
- [x] F5 Email preview in dry run, skipped list, "Behind the scenes" timeline

## Test (Step 4)
- [x] Every endpoint in spec.md, AC1-AC6 with a local MongoDB and a scripted LLM
- [ ] AC1-AC3 with real Groq/NVIDIA + Tavily + Gmail keys on the Vercel preview
