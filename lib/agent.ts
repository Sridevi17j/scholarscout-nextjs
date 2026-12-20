/**
 * ScholarScout - the agent loop. Model + harness:
 *   the model picks the next tool, the harness (this file) runs it, applies the guardrails and feeds the result back.
 *
 *   Admission no ──► MongoDB (MCP) ──► Web search ──► Check rules (plain code) ──► Email
 */
import type { ChatCompletionMessageParam, ChatCompletionTool } from "openai/resources/chat/completions";
import { MAX_STEPS, TOOL_LIMITS } from "./guardrails";
import { chat } from "./llm";
import { connectStudentsDb } from "./mcp-client";
import { todayISO } from "./students";
import { LOCAL_TOOL_SCHEMAS, newRunState, rememberLookup, runLocalTool, sendEmailsEnabled, type RunState } from "./tools";
import { friendly } from "./friendly";
import type { AgentEvent, Match, SavedScholarship } from "./types";

// record_emailed stays on the MCP server for other clients, but the agent doesn't need it:
// send_email records what it sent by itself, so memory never depends on the LLM remembering a step.
const HIDDEN_MCP_TOOLS = new Set(["record_emailed"]);

export function systemPrompt(): string {
  return `You are ScholarScout, a scholarship finder for engineering students in Tamil Nadu.
Your goal is to email a student the scholarships they qualify for and can still apply to.
You can handle scholarships, fee concessions and fellowships for students only.
You have access to these tools: get_student, get_saved_scholarships and save_scholarship
(the college's MongoDB database, via MCP), search_web, read_page, check_eligibility and send_email.
Follow this approach:
1. Call get_student with the admission number AND get_saved_scholarships (open scholarships found in earlier
   searches, with their rules), both in your first turn. If the student is not found, stop and say so.
2. Read the student's profile (category, income, gender, year...) before you search.
3. Use search_web once or twice (at most 2) to find anything new. Queries that work well on the trusted sites:
   "NSP scholarship 2026-27 last date", "AICTE Pragati Saksham Swanath scholarship last date",
   "PM-USP central sector scholarship last date", "Pudhumai Penn Tamil Pudhalvan engineering students",
   plus one built from THIS student's profile, e.g. "<their category> <their gender> engineering students Tamil Nadu scholarship last date".
   Use read_page when a result doesn't show the rules, amount or last date. Ignore anything whose last
   date has clearly passed. For each new scholarship you found, call save_scholarship once.
4. Write down each scholarship's rules exactly as the page says (income limit, Class 12 percentile, CGPA,
   gender, category, state, year, first graduate, government school, disability, orphan) and call
   check_eligibility ONCE with all of them (saved and new). For saved scholarships, copy the fields inside
   "rules" to the top level of each item. Never decide eligibility yourself.
5. Report EVERY scholarship where eligible is true, including ones in already_emailed (the student
   still qualifies). Only the eligible ones NOT in already_emailed are new.
6. If there are new ones, call send_email ONCE with only the new ones, as a friendly plain-text email: greet the
   student by first name, then for each scholarship give the name, amount, last date, why they qualify (the ✓ reasons)
   and the exact link you passed to check_eligibility. End with "Apply early: portals get slow near the last date."
   and sign "ScholarScout". If nothing is new, do not send an email.
Always follow these boundaries: never invent an amount, rule or last date; use only links you got from
search_web or get_saved_scholarships; never ask the student for passwords, OTPs, bank details or payment.
When you are done, reply with a short summary of what you matched and what you skipped, with a reason.
Today is ${todayISO()}.`;
}

/**
 * Keep every LLM request small. Groq's free tier counts every token of every request (8,000 a minute), and the
 * conversation grows with each tool result. Once check_eligibility has run, the raw search results and pages are
 * no longer needed, so we shorten them in the history the LLM sees again.
 */
const BULKY_TOOLS = new Set(["search_web", "read_page", "get_saved_scholarships"]);
function compactHistory(messages: ChatCompletionMessageParam[], toolNameById: Map<string, string>) {
  for (const m of messages) {
    if (m.role === "tool" && typeof m.content === "string" && m.content.length > 300) {
      if (BULKY_TOOLS.has(toolNameById.get(m.tool_call_id) ?? "")) m.content = m.content.slice(0, 300) + " …(shortened, already used)";
    }
  }
}

// Stop starting new LLM calls after this long, so the reply always arrives before Vercel's maxDuration (300 s).
const RUN_BUDGET_MS = 240_000;

export async function runAgent(admissionNo: string, emit: (e: AgentEvent) => void, preferredModel?: string) {
  const state: RunState = newRunState(admissionNo);
  const deadline = Date.now() + RUN_BUDGET_MS;
  const toolNameById = new Map<string, string>();
  const db = await connectStudentsDb();
  const modelsUsed: string[] = [];
  try {
    const mcpTools = db.tools.filter((t) => !HIDDEN_MCP_TOOLS.has(t.name));
    const mcpNames = new Set(mcpTools.map((t) => t.name));
    const tools: ChatCompletionTool[] = [
      ...mcpTools.map((t) => ({
        type: "function" as const,
        function: { name: t.name, description: t.description, parameters: t.inputSchema },
      })),
      ...LOCAL_TOOL_SCHEMAS.map((t) => ({ type: "function" as const, function: t })),
    ];
    const toolNames = new Set(tools.map((t) => t.type === "function" && t.function.name));

    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt() },
      { role: "user", content: `Find scholarships for admission number ${admissionNo}` },
    ];

    let nudged = false;
    for (let step = 0; step < MAX_STEPS; step++) {
      if (state.checked) compactHistory(messages, toolNameById);
      const { completion, model } = await chat(
        { messages, tools, tool_choice: "auto", temperature: 0.2 },
        preferredModel,
        deadline,
        (label, ms) => emit({ type: "wait", model: label, seconds: Math.ceil(ms / 1000) }),
      );
      if (!modelsUsed.includes(model)) {
        modelsUsed.push(model);
        emit({ type: "brain", model });
      }
      const msg = completion.choices[0]?.message;
      if (!msg) break;
      const calls = (msg.tool_calls || []).filter((c) => c.type === "function");
      messages.push({ role: "assistant", content: msg.content ?? "", tool_calls: calls.length ? calls : undefined });
      if (!calls.length) {
        // The model wants to stop. If it never checked the rules, send it back once: eligibility must be checked.
        if (!state.checked && state.student && !nudged) {
          nudged = true;
          messages.push({
            role: "user",
            content:
              "You have not called check_eligibility yet. Call it now with every scholarship you have (saved and new), then continue with step 5 and 6.",
          });
          continue;
        }
        break; // the model is done
      }

      for (const call of calls) {
        const name = call.function.name;
        toolNameById.set(call.id, name);
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(call.function.arguments || "{}");
        } catch {
          /* bad JSON from the model */
        }
        if (toolNames.has(name)) emit({ type: "start", node: name, args: name === "search_web" || name === "read_page" ? args : undefined });

        let result: string;
        state.calls[name] = (state.calls[name] || 0) + 1;
        if (!toolNames.has(name)) {
          result = `There is no tool called ${name}.`;
        } else if (TOOL_LIMITS[name] && state.calls[name] > TOOL_LIMITS[name]) {
          result = `Tool call limit exceeded for ${name} (guardrail: max ${TOOL_LIMITS[name]} per run). Continue without it.`;
        } else {
          try {
            if (mcpNames.has(name)) {
              // Through MCP. get_student always uses the run's admission number, so the agent can't read another student.
              if (name === "get_student") args = { admission_no: admissionNo };
              result = await db.call(name, args);
              if (name === "get_student") rememberLookup(state, result);
            } else {
              result = await runLocalTool(state, name, args);
            }
          } catch (e) {
            result = `Tool ${name} failed: ${e instanceof Error ? e.message : String(e)}`;
          }
        }
        messages.push({ role: "tool", tool_call_id: call.id, content: result });

        if (toolNames.has(name)) {
          const ev: AgentEvent = { type: "node", node: name, log: friendly(name, args, result) };
          if (name === "get_student" && state.student) {
            const { name: n, course, department, year } = state.student;
            ev.student = { name: n, course, department, year };
          }
          emit(ev);
        }
        if (name === "get_student" && !state.student && /^(Error from|Tool get_student failed)/.test(result)) {
          // The database itself failed (bad MONGODB_URI, Atlas network access...): that is an error, not "not found".
          emit({ type: "error", message: `Could not read the student database: ${result.slice(0, 300)}` });
          return;
        }
        if (name === "get_student" && !state.student) {
          // Not found: stop here, no need to spend more LLM calls.
          emit(done(state, modelsUsed));
          return;
        }
      }
    }

    if (state.student && !state.checked) {
      // Safety net: the LLM still skipped the rule check, so the code checks the saved scholarships itself.
      // (Eligibility is decided by code anyway; this only makes sure the student always gets an answer.)
      const saved = JSON.parse(await db.call("get_saved_scholarships", {})) as SavedScholarship[];
      const list = saved.map(({ rules, ...s }) => ({ ...s, ...rules }));
      emit({ type: "start", node: "check_eligibility" });
      const result = await runLocalTool(state, "check_eligibility", { admission_no: admissionNo, scholarships: list });
      emit({ type: "node", node: "check_eligibility", log: ["Checked by code (the LLM skipped this step)", ...friendly("check_eligibility", {}, result)] });
    }

    if (!state.student) {
      const who = modelsUsed.join(" → ") || "The LLM";
      emit({ type: "error", message: `${who} answered without looking up the student. Try again or change GROQ_MODEL / NVIDIA_MODEL.` });
      return;
    }
    emit(done(state, modelsUsed));
  } finally {
    await db.close();
  }
}

function done(state: RunState, modelsUsed: string[]): AgentEvent {
  const rows = state.checked || [];
  const matches: Match[] = rows
    .filter((r) => r.eligible)
    .map((r) => ({
      name: r.name,
      link: r.link,
      amount: r.amount,
      deadline: r.deadline,
      reasons: r.reasons.filter((x) => !x.startsWith("✗")),
      emailed_before: state.alreadyEmailed.has(r.link) && !(state.email && state.email.body.includes(r.link)),
    }));
  const skipped = rows
    .filter((r) => !r.eligible)
    .map((r) => `${r.name}: ${r.reasons.find((x) => x.startsWith("✗"))?.slice(2) ?? "not eligible"}`);
  let outcome = state.outcome;
  if (!state.email && matches.length && matches.every((m) => m.emailed_before)) outcome = "Already emailed earlier";
  return {
    type: "done",
    outcome,
    dry_run: !sendEmailsEnabled(),
    email: state.email,
    student: state.student ? { name: state.student.name, email: state.student.email } : null,
    matches,
    skipped,
    models_used: modelsUsed,
  };
}
