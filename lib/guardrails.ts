// GUARDRAILS - plain rules the LLM cannot talk its way around.
import type { RunState } from "./tools";

/** INPUT guardrail: the admission number must look like 23CSE001, or the agent never starts. */
export const ADMISSION_NO = /^\d{2}[A-Z]{2,4}\d{3}$/;

/** COST guardrails: max calls per run for each tool. */
export const TOOL_LIMITS: Record<string, number> = {
  search_web: 2, // 1 Tavily credit each; also keeps the LLM prompt small
  read_page: 3,
  send_email: 2, // never spam the student
  check_eligibility: 3,
};

/** The agent loop stops after this many LLM turns, whatever happens. */
export const MAX_STEPS = 14;

export const MAX_PER_EMAIL = 6;

export function linksIn(text: string): string[] {
  return [...text.matchAll(/https?:\/\/[^\s)>\]]+/g)].map((m) => m[0].replace(/[.,]+$/, ""));
}

/** OUTPUT guardrail, runs just before send_email. Returns what is wrong, or null if the email may go. */
export function emailProblem(state: RunState, body: string): string | null {
  if (!state.student) return "the student was not looked up yet (call get_student first)";
  const links = [...new Set(linksIn(body))];
  if (!links.length) return "the email has no apply links";
  if (links.length > MAX_PER_EMAIL) return `more than ${MAX_PER_EMAIL} scholarships`;
  const unchecked = links.filter((l) => !state.eligibleLinks.has(l));
  if (unchecked.length) return `these links did not pass check_eligibility: ${JSON.stringify(unchecked)}`;
  const repeats = links.filter((l) => state.alreadyEmailed.has(l));
  if (repeats.length) return `these were already emailed before: ${JSON.stringify(repeats)}`;
  return null;
}
