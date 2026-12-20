// Shared types. The API contract in spec.md uses these shapes.

export type Student = {
  admission_no: string;
  name: string;
  email: string;
  course: string;
  department: string;
  year: number;
  cgpa: number;
  class12_percentile?: number;
  family_income: number; // rupees per year
  category: string; // OC / BC / MBC / SC / ST ...
  state: string;
  gender: string; // "female" / "male"
  first_graduate: boolean;
  govt_school: boolean;
  disability: boolean;
  orphan_or_lost_parent?: boolean;
  hostel?: boolean;
};

/** The eligibility rules of one scholarship, as written on its page. Empty = the page doesn't say. */
export type Rules = {
  max_family_income?: number | null;
  min_cgpa?: number | null;
  min_class12_percentile?: number | null;
  gender?: string | null;
  categories?: string[] | null;
  states?: string[] | null;
  years?: number[] | null;
  first_graduate_only?: boolean;
  govt_school_only?: boolean;
  disability_only?: boolean;
  orphan_only?: boolean;
};

/** What check_eligibility receives for each scholarship: name, link, amount, deadline + the rules. */
export type ScholarshipToCheck = Rules & {
  name: string;
  link: string;
  amount: string;
  deadline: string; // YYYY-MM-DD, "" if the page gives none
};

export type SavedScholarship = {
  name: string;
  link: string;
  apply_at?: string;
  amount: string;
  deadline: string;
  rules: Rules;
  found_by_query?: string;
  verified_on?: string;
};

export type EmailedEntry = { scholarship: string; link: string };

export type StudentLookup =
  | { found: true; student: Student; already_emailed: EmailedEntry[] }
  | { found: false; message: string };

export type CheckRow = {
  name: string;
  link: string;
  amount: string;
  deadline: string;
  eligible: boolean;
  reasons: string[];
};

export type Match = {
  name: string;
  link: string;
  amount: string;
  deadline: string;
  reasons: string[];
  emailed_before: boolean;
};

/** Server-sent events from POST /api/find (see spec.md). */
export type AgentEvent =
  | { type: "brain"; model: string }
  | { type: "wait"; model: string; seconds: number }
  | { type: "start"; node: string; args?: Record<string, unknown> }
  | {
      type: "node";
      node: string;
      log: string[];
      student?: Pick<Student, "name" | "course" | "department" | "year">;
    }
  | {
      type: "done";
      outcome: string;
      dry_run: boolean;
      email: { to?: string; subject: string; body: string } | null;
      student: { name: string; email: string } | null;
      matches: Match[];
      skipped: string[];
      models_used: string[];
    }
  | { type: "error"; message: string };

export type AppConfig = {
  db: boolean;
  search: "live" | "off";
  email: "gmail" | "dry-run";
  llm: { models: string[]; ready: boolean }; // models as "provider:model", in fallback order
  mcp_endpoint: boolean;
};
