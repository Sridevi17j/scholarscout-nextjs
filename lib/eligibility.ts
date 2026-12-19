// Plain TypeScript decides eligibility, not the LLM. Income Rs 1.8L vs limit Rs 2.5L is a comparison, not a guess.
import type { CheckRow, ScholarshipToCheck, Student } from "./types";

export function rupees(n: number): string {
  return n >= 100000 ? `Rs ${+(n / 100000).toFixed(2)}L` : `Rs ${n.toLocaleString("en-IN")}`;
}

function fmtDate(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

const has = <T>(v: T | null | undefined): v is T => v !== null && v !== undefined;

/** Compare one scholarship's rules with one student. */
export function check(s: Student, r: ScholarshipToCheck, todayIso: string): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  let ok = true;
  const rule = (passed: boolean, text: string) => {
    ok = ok && passed;
    reasons.push((passed ? "✓ " : "✗ ") + text);
  };

  if (/^\d{4}-\d{2}-\d{2}$/.test(r.deadline || "")) {
    const open = r.deadline >= todayIso;
    rule(open, `last date ${fmtDate(r.deadline)}` + (open ? "" : " has passed"));
  } else {
    reasons.push("⚠ last date not on the page, confirm it on the portal");
  }
  if (has(r.max_family_income)) {
    const pass = s.family_income <= r.max_family_income;
    rule(pass, `income ${rupees(s.family_income)} ${pass ? "≤" : ">"} ${rupees(r.max_family_income)}`);
  }
  if (has(r.min_cgpa)) {
    const pass = s.cgpa >= r.min_cgpa;
    rule(pass, `CGPA ${s.cgpa} ${pass ? "≥" : "<"} ${r.min_cgpa}`);
  }
  if (has(r.min_class12_percentile)) {
    const p = s.class12_percentile ?? 0;
    const pass = p >= r.min_class12_percentile;
    rule(pass, `Class 12 percentile ${p} ${pass ? "≥" : "<"} ${r.min_class12_percentile}`);
  }
  if (r.gender) rule(s.gender.toLowerCase() === r.gender.toLowerCase(), `for ${r.gender.toLowerCase()} students`);
  if (r.categories?.length)
    rule(
      r.categories.map((c) => c.toUpperCase()).includes(s.category.toUpperCase()),
      `category ${s.category} (needs ${r.categories.join("/")})`,
    );
  if (r.states?.length)
    rule(
      r.states.map((x) => x.toLowerCase()).includes(s.state.toLowerCase()),
      `state ${s.state} (needs ${r.states.join("/")})`,
    );
  if (r.years?.length) rule(r.years.includes(s.year), `year ${s.year} (open to year ${r.years.join("/")})`);
  if (r.first_graduate_only) rule(!!s.first_graduate, "first graduate in the family");
  if (r.govt_school_only) rule(!!s.govt_school, "studied in a government school");
  if (r.disability_only) rule(!!s.disability, "for students with a disability");
  if (r.orphan_only) rule(!!s.orphan_or_lost_parent, "orphan or lost a parent");
  return { ok, reasons };
}

export function checkAll(student: Student, list: ScholarshipToCheck[], todayIso: string): CheckRow[] {
  return list.map((r) => {
    const { ok, reasons } = check(student, r, todayIso);
    return { name: r.name, link: r.link, amount: r.amount, deadline: r.deadline, eligible: ok, reasons };
  });
}
