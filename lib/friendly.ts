// Plain-English lines for each tool call, for the timeline on the page (no raw JSON).
import { rupees } from "./eligibility";

function parse<T = unknown>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function friendly(name: string, args: Record<string, unknown>, result: string): string[] {
  if (/limit exceeded/i.test(result)) return ["Skipped: call limit reached (guardrail)"];
  if (result.startsWith("Blocked by guardrail")) return ["x " + result.split(". Fix")[0]];
  if (/^(Tool \w+ failed|Error from)/.test(result)) return ["x " + result.slice(0, 200)];

  switch (name) {
    case "get_student": {
      const r = parse<{ found: boolean; message?: string; student?: Record<string, never>; already_emailed?: unknown[] }>(result);
      if (!r?.found || !r.student) return ["x " + (r?.message || "Student not found")];
      const s = r.student as unknown as Record<string, string & number>;
      const lines = [
        `Found ${s.name} · ${s.course} ${s.department}, year ${s.year}`,
        `CGPA ${s.cgpa} · family income ${rupees(Number(s.family_income))} · ${s.category} · ${s.state} · ${s.gender}`,
      ];
      if (r.already_emailed?.length) lines.push(`Already emailed ${r.already_emailed.length} scholarships before (will skip them)`);
      return lines;
    }
    case "search_web": {
      const titles = result
        .split("\n")
        .filter((l) => l.startsWith("[") && l.includes("]("))
        .map((l) => l.slice(1, l.indexOf("](")));
      return [`Searched: "${String(args.query ?? "")}"`, ...titles.slice(0, 5).map((t) => `· ${t}`)];
    }
    case "read_page":
      return ["Opened " + String(args.url ?? "").split("//").pop()?.split("/")[0]];
    case "check_eligibility": {
      const rows = parse<{ name: string; eligible: boolean; reasons: string[] }[]>(result);
      if (!Array.isArray(rows)) return [result];
      return rows.map((r) =>
        r.eligible ? `✓ ${r.name}` : `x ${r.name}: ${r.reasons.find((x) => x.startsWith("✗"))?.slice(2) ?? "not eligible"}`,
      );
    }
    case "get_saved_scholarships": {
      const rows = parse<{ name: string }[]>(result);
      const n = Array.isArray(rows) ? rows.length : 0;
      return [`${n} open scholarships saved from earlier searches`, ...(rows || []).slice(0, 6).map((r) => `· ${r.name}`)];
    }
    case "save_scholarship":
      return [(parse<string>(result) ?? result).replace("Saved", "Saved to MongoDB:")];
    case "send_email":
      return [result];
    default:
      return [result.slice(0, 200)];
  }
}
