# Backend rules (app/api/ + lib/)

- You own `app/api/`, `lib/`, `scripts/` and `data/`. Never edit `components/` or the app pages.
- Every endpoint matches the API contract in `spec.md` exactly (paths, JSON fields, status codes, event types). Change the spec first, then the code.
- Route files stay thin: validate input, call `lib/`, return. The agent loop is `lib/agent.ts`.
- Serverless (Vercel): no subprocesses, no writing to disk, no in-memory state shared between requests. Per-run state lives in a `RunState` object created per request. MongoDB is the only long-term memory.
- Reuse the cached MongoDB client from `lib/db.ts`; never create a client per call.
- No `runtime` or `dynamic` exports (Cache Components). The Node.js runtime is the default and is required by `mongodb` and `nodemailer`.
- Secrets only from `process.env`. Never return a secret, a stack trace or another student's data in a response.
- Guardrails (`lib/guardrails.ts`) are code, not prompts:
  - input: admission number must match `^\d{2}[A-Z]{2,4}\d{3}$`, else 400 and the agent never starts
  - cost: max 2 `search_web`, 3 `read_page`, 2 `send_email`, 14 LLM steps per run
  - output: before `send_email`, every link must have passed `check_eligibility` in this run, at most 6, none emailed before
  - the agent can only read and email the student whose admission number was submitted
- `SEND_EMAILS=false` (default) is a dry run: nothing is sent, the email comes back in the `done` event, and the
  scholarships are still logged in `scholarship_emails` with `dry_run: true`.
- LLM budget (Groq free tier = 8,000 tokens per minute, prompt + `max_tokens` count): keep tool results short, cap `max_tokens`, shorten old tool results once used, and wait on a short 429 instead of failing.
- Errors inside a tool are returned to the LLM as text, so the agent can recover. Errors outside the loop become an `error` event.
