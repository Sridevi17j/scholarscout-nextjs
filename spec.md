# ScholarScout: Spec

## What it does
A student types their **admission number** (e.g. `23CSE001`). The agent:
1. reads their record from MongoDB through MCP (`get_student`): CGPA, family income, category, gender, email...
2. reads scholarships saved from earlier searches (`get_saved_scholarships`) and searches trusted sites for new ones (`search_web`, `read_page`), saving each new one (`save_scholarship`)
3. checks every rule against the record in plain code (`check_eligibility`)
4. emails the student only the new scholarships they qualify for (`send_email`), and logs them in `scholarship_emails`

## Features
- **F1 Lookup**: admission number in, student record out. Unknown number: "We couldn't find ..." state.
- **F2 Web search**: Tavily, limited to trusted domains (scholarships.gov.in, aicte.gov.in, buddy4study.com, tn.gov.in, ...). Without `TAVILY_API_KEY`, saved scholarships only.
- **F3 LLM**: Groq first (`GROQ_API_KEY`, `openai/gpt-oss-120b`), NVIDIA as backup (`NVIDIA_API_KEY`, `poolside/laguna-xs-2.1`, `nvidia/nemotron-3.5-super-vl-120b-a12b`). Both OpenAI-compatible. `GROQ_MODEL` / `NVIDIA_MODEL` are comma-separated lists; each model gets `LLM_TIMEOUT_MS` (20 s) before the next one is tried.
- **F3b Always checked**: if the LLM tries to stop before `check_eligibility`, it is told once to call it; if it still doesn't, the code checks the saved scholarships itself (the log says "Checked by code").
- **F4 Rule checks**: income, CGPA, Class 12 percentile, gender, category, state, year, first graduate, government school, disability, orphan, last date. Each result has reasons like `✓ income Rs 1.8L ≤ Rs 4.5L`.
- **F5 Email**: Gmail SMTP when `SEND_EMAILS=true`; dry run (no send, preview on the page) when false. The address always comes from MongoDB.
- **F6 Memory**: a scholarship emailed once is never emailed again (`scholarship_emails`). A second run still shows it, marked "Emailed to you earlier".
- **F7 Behind the scenes**: a toggle that shows every tool call with its real name, which LLM answered, MCP and guardrail markers.
- **F8 MCP endpoint**: the same students-db MCP server at `/api/mcp` for external MCP clients (only when `MCP_AUTH_TOKEN` is set).

## Data (MongoDB, db `scholarscout`)
| Collection | Document |
|---|---|
| `students` | `admission_no, name, email, course, department, year, cgpa, class12_percentile, family_income, category, state, gender, first_graduate, govt_school, disability, orphan_or_lost_parent, hostel` |
| `scholarships` | `name, link, apply_at, amount, deadline (YYYY-MM-DD or ""), rules {max_family_income, min_cgpa, min_class12_percentile, gender, categories[], states[], years[], first_graduate_only, govt_school_only, disability_only, orphan_only}, found_by_query, verified_on` |
| `scholarship_emails` | `admission_no, scholarship, link, deadline, sent_at, dry_run` |

Seed data: `data/students.json` (15 made-up students), `data/scholarships.json` (6 real schemes, verified 19 Dec 2026).

## API contract
All JSON. Types are in `lib/types.ts`.

### `GET /api/config`
What is connected. Never returns secrets.
```json
200 { "db": true, "search": "live" | "off", "email": "gmail" | "dry-run",
      "llm": { "models": ["groq:openai/gpt-oss-120b", "nvidia:poolside/laguna-xs-2.1"], "ready": true },
      "mcp_endpoint": false }
```

### `POST /api/find`
Request: `{ "admission_no": "23CSE001", "model": "groq:openai/gpt-oss-120b" }` (`model` optional: which entry of `llm.models` goes first)

Errors (plain JSON, before the stream starts):
| Status | Body | When |
|---|---|---|
| 400 | `{ "error": "Send JSON: ..." }` | body is not JSON |
| 400 | `{ "error": "That does not look like an admission number (e.g. 23CSE001)." }` | fails `^\d{2}[A-Z]{2,4}\d{3}$` after trim + uppercase |
| 503 | `{ "error": "Server is missing MONGODB_URI, GROQ_API_KEY or NVIDIA_API_KEY. ..." }` | required env var missing |

Success: `200`, `Content-Type: text/event-stream`. Each event is one line `data: <json>` followed by a blank line:
| `type` | Fields | Meaning |
|---|---|---|
| `brain` | `model` | an LLM answered, as `provider:model` (a second one means fallback) |
| `wait` | `model`, `seconds` | the LLM is rate limited (Groq free tier: 8,000 tokens/minute); the agent waits and retries |
| `start` | `node`, `args?` | the agent called a tool (`args` only for `search_web`, `read_page`) |
| `node` | `node`, `log: string[]`, `student?: {name, course, department, year}` | the tool finished; `log` is plain English. Lines starting `x ` are failures, `✓ ` passes |
| `done` | `outcome, dry_run, email: {to, subject, body} \| null, student: {name, email} \| null, matches: Match[], skipped: string[], models_used: string[]` | last event of a run. `student: null` means not found |
| `error` | `message` | the run failed; last event |

`Match = { name, link, amount, deadline, reasons: string[], emailed_before: boolean }`.
`outcome` is one of: `"Email sent to <email>."`, `"Dry run: ..."`, `"No email sent."`, `"Already emailed earlier"`.

Tool names (`node`): `get_student`, `get_saved_scholarships`, `save_scholarship` (MCP), `search_web`, `read_page`, `check_eligibility`, `send_email`.

### `GET|POST|DELETE /api/mcp`
MCP Streamable HTTP, stateless, JSON responses. Header `Authorization: Bearer <MCP_AUTH_TOKEN>`.
- `404 { "error": "The MCP endpoint is off..." }` when `MCP_AUTH_TOKEN` is not set; `401` on a wrong token.
- Tools: `get_student {admission_no}`, `get_saved_scholarships {}`, `save_scholarship {name, link, amount, deadline, rules, found_by_query}`, `record_emailed {admission_no, scholarships[]}`.

## Acceptance criteria
- **AC1** `23CSE001` (Priya) matches PM-USP CSSS, AICTE Pragati and Pudhumai Penn; Saksham, Swanath and Tamil Pudhalvan are skipped with a reason.
- **AC2** `22CSE009` (Harini, income Rs 12L) matches nothing; the page says "Nothing new for you right now".
- **AC3** Running `23CSE001` twice sends no second email; the cards say "Emailed to you earlier".
- **AC4** `hello` is rejected with 400 and the agent never starts; `99XYZ999` shows "We couldn't find".
- **AC5** With `SEND_EMAILS=false` nothing is sent and the page shows the email preview.
- **AC6** `npm run build` passes; the page is readable at 375 px.
