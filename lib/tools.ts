/**
 * TOOLS - what the agent can use. The agent decides which one to call, and when.
 *
 *  1. MongoDB (MCP)   get_student, get_saved_scholarships, save_scholarship   (lib/students-mcp.ts)
 *  2. Web search      search_web, read_page          Tavily, trusted scholarship sites only
 *                     check_eligibility              plain TypeScript compares the rules with the student
 *  3. Email           send_email                     Gmail (SMTP + App Password), dry run by default
 */
import nodemailer from "nodemailer";
import { tavily } from "@tavily/core";
import { checkAll } from "./eligibility";
import { emailProblem, linksIn } from "./guardrails";
import { recordEmailed, todayISO } from "./students";
import type { CheckRow, ScholarshipToCheck, Student, StudentLookup } from "./types";

// Only these sites are searched, so the agent never picks up fake or copied listings.
export const TRUSTED_SITES = [
  "scholarships.gov.in", // National Scholarship Portal (NSP)
  "aicte.gov.in", // AICTE (Pragati, Saksham, Swanath)
  "aicte-india.org",
  "buddy4study.com",
  "tn.gov.in", // Tamil Nadu government
  "tnega.tn.gov.in",
  "umisscholarship.tn.gov.in",
  "education.gov.in",
  "myscheme.gov.in",
];

export const sendEmailsEnabled = () => (process.env.SEND_EMAILS || "false").toLowerCase() === "true";
export const hasSearch = () => Boolean(process.env.TAVILY_API_KEY);

/** Everything one run of the agent remembers. A fresh object per request: nothing leaks between students. */
export type RunState = {
  admissionNo: string;
  student: Student | null;
  alreadyEmailed: Set<string>; // links emailed in earlier runs (from MongoDB)
  eligibleLinks: Set<string>; // links that passed check_eligibility in THIS run
  checked: CheckRow[] | null;
  email: { to: string; subject: string; body: string } | null;
  outcome: string;
  calls: Record<string, number>;
};

export function newRunState(admissionNo: string): RunState {
  return {
    admissionNo,
    student: null,
    alreadyEmailed: new Set(),
    eligibleLinks: new Set(),
    checked: null,
    email: null,
    outcome: "No email sent.",
    calls: {},
  };
}

export function rememberLookup(state: RunState, text: string) {
  try {
    const found = JSON.parse(text) as StudentLookup;
    if (found.found) {
      state.student = found.student;
      state.alreadyEmailed = new Set(found.already_emailed.map((e) => e.link));
    }
  } catch {
    /* not JSON: ignore */
  }
}

// ---------------- JSON schemas the LLM sees (OpenAI function-calling format) ----------------
const ruleProps = {
  max_family_income: { type: ["integer", "null"], description: "rupees per year" },
  min_cgpa: { type: ["number", "null"], description: "out of 10" },
  min_class12_percentile: { type: ["number", "null"], description: 'e.g. 80 for "above the 80th percentile"' },
  gender: { type: ["string", "null"], description: '"female" or "male"' },
  categories: { type: ["array", "null"], items: { type: "string" }, description: 'e.g. ["BC","MBC","DNC"]' },
  states: { type: ["array", "null"], items: { type: "string" }, description: 'e.g. ["Tamil Nadu"]' },
  years: { type: ["array", "null"], items: { type: "integer" }, description: "years of study allowed, e.g. [1]" },
  first_graduate_only: { type: "boolean" },
  govt_school_only: { type: "boolean" },
  disability_only: { type: "boolean" },
  orphan_only: { type: "boolean", description: "orphan, or lost a parent (e.g. AICTE Swanath)" },
};

export const LOCAL_TOOL_SCHEMAS = [
  {
    name: "search_web",
    description:
      'Search trusted scholarship sites (NSP, AICTE, Buddy4Study, Tamil Nadu govt). Use a short query, e.g. "scholarship BC students Tamil Nadu engineering last date".',
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  {
    name: "read_page",
    description: "Open one scholarship page to read its eligibility rules, amount and last date.",
    parameters: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
  },
  {
    name: "check_eligibility",
    description:
      "Check the student against each scholarship's rules. Plain code does the comparing, not the AI, so the result can be trusted. Only scholarships that pass may go in the email. Leave a rule out if the page doesn't say.",
    parameters: {
      type: "object",
      properties: {
        admission_no: { type: "string" },
        scholarships: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              link: { type: "string" },
              amount: { type: "string", description: 'e.g. "Rs 50,000 per year"' },
              deadline: { type: "string", description: "YYYY-MM-DD, empty if not found" },
              ...ruleProps,
            },
            required: ["name", "link", "amount", "deadline"],
          },
        },
      },
      required: ["admission_no", "scholarships"],
    },
  },
  {
    name: "send_email",
    description:
      "Email the student their matched scholarships (plain text). The address comes from MongoDB, so the email can only reach the student themselves.",
    parameters: {
      type: "object",
      properties: { admission_no: { type: "string" }, subject: { type: "string" }, body: { type: "string" } },
      required: ["admission_no", "subject", "body"],
    },
  },
];

// ---------------- 2. WEB SEARCH ----------------
async function searchWeb(query: string): Promise<string> {
  if (!hasSearch()) return "Web search is not set up (no TAVILY_API_KEY). Use get_saved_scholarships instead.";
  const client = tavily({ apiKey: process.env.TAVILY_API_KEY });
  // 4 results x 500 characters: enough to spot a scholarship, small enough for free-tier token limits.
  const { results } = await client.search(query, { maxResults: 4, includeDomains: TRUSTED_SITES });
  if (!results.length) return "No results on the trusted sites. Try a shorter query.";
  return results.map((r) => `[${r.title}](${r.url})\n${(r.content || "").slice(0, 500)}`).join("\n\n");
}

async function readPage(url: string): Promise<string> {
  if (!hasSearch()) return "Web search is not set up (no TAVILY_API_KEY), so pages can't be opened.";
  const client = tavily({ apiKey: process.env.TAVILY_API_KEY });
  const { results } = await client.extract([url]);
  return results[0]?.rawContent?.slice(0, 2500) || "Could not read this page.";
}

// ---------------- 3. EMAIL ----------------
async function sendEmail(state: RunState, subject: string, body: string): Promise<string> {
  const s = state.student!;
  const to = s.email;
  // Which checked scholarships are in this email: those get recorded in scholarship_emails (long-term memory).
  const links = new Set(linksIn(body));
  const inEmail = (state.checked || []).filter((r) => r.eligible && links.has(r.link));
  const dryRun = !sendEmailsEnabled();

  if (!dryRun) {
    const sender = process.env.GMAIL_ADDRESS;
    const pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
    if (!sender || !pass) return "Email is not set up: GMAIL_ADDRESS and GMAIL_APP_PASSWORD are required when SEND_EMAILS=true.";
    const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: sender, pass } });
    await transport.sendMail({ from: `ScholarScout <${sender}>`, to, subject, text: body });
  }
  await recordEmailed(state.admissionNo, inEmail, dryRun);
  inEmail.forEach((r) => state.alreadyEmailed.add(r.link));
  state.email = { to, subject, body };
  state.outcome = dryRun
    ? `Dry run: email for ${to} was not sent (SEND_EMAILS=false). Logged to scholarship_emails.`
    : `Email sent to ${to}.`;
  return state.outcome;
}

// ---------------- dispatch for the non-MCP tools ----------------
export async function runLocalTool(state: RunState, name: string, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case "search_web":
      return searchWeb(String(args.query || ""));
    case "read_page":
      return readPage(String(args.url || ""));
    case "check_eligibility": {
      if (!state.student) return "Call get_student first.";
      const list = (Array.isArray(args.scholarships) ? args.scholarships : []) as ScholarshipToCheck[];
      const rows = checkAll(state.student, list, todayISO());
      state.checked = [...(state.checked || []).filter((o) => !rows.some((r) => r.link === o.link)), ...rows];
      rows.filter((r) => r.eligible).forEach((r) => state.eligibleLinks.add(r.link));
      return JSON.stringify(rows.map(({ name, link, eligible, reasons }) => ({ name, link, eligible, reasons })));
    }
    case "send_email": {
      const body = String(args.body || "");
      const problem = emailProblem(state, body); // OUTPUT guardrail
      if (problem) return `Blocked by guardrail: ${problem}. Fix the email and try again.`;
      return sendEmail(state, String(args.subject || "Scholarships you qualify for"), body);
    }
    default:
      return `Unknown tool ${name}.`;
  }
}
