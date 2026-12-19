// Data access for the "students DB". The MCP server (lib/students-mcp.ts) wraps these functions as tools.
import { EMAILS, SCHOLARSHIPS, STUDENTS, getDb } from "./db";
import type { EmailedEntry, SavedScholarship, Student, StudentLookup } from "./types";

export async function getStudent(admissionNo: string): Promise<StudentLookup> {
  const adm = admissionNo.trim().toUpperCase();
  const db = await getDb();
  const student = await db.collection<Student>(STUDENTS).findOne({ admission_no: adm }, { projection: { _id: 0 } });
  if (!student) return { found: false, message: `No student with admission number ${admissionNo}.` };
  const sent = await db
    .collection(EMAILS)
    .find({ admission_no: adm }, { projection: { _id: 0, scholarship: 1, link: 1 } })
    .toArray();
  return { found: true, student: student as Student, already_emailed: sent as unknown as EmailedEntry[] };
}

export function todayISO(): string {
  // Students are in India, so "today" is today in IST, not in the server's time zone (UTC on Vercel).
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

/** Scholarships found on trusted sites in earlier runs that are still open (or have no fixed last date). */
export async function getSavedScholarships(): Promise<SavedScholarship[]> {
  const db = await getDb();
  const rows = await db
    .collection(SCHOLARSHIPS)
    .find({ $or: [{ deadline: { $gte: todayISO() } }, { deadline: "" }] }, { projection: { _id: 0 } })
    .toArray();
  return rows as unknown as SavedScholarship[];
}

export async function saveScholarship(s: SavedScholarship): Promise<string> {
  const db = await getDb();
  const doc = { ...s, verified_on: todayISO() };
  await db.collection(SCHOLARSHIPS).updateOne({ link: doc.link, name: doc.name }, { $set: doc }, { upsert: true });
  return `Saved ${doc.name}.`;
}

export async function recordEmailed(
  admissionNo: string,
  scholarships: { name: string; link: string; deadline: string }[],
  dryRun = false,
): Promise<string> {
  const adm = admissionNo.trim().toUpperCase();
  if (scholarships.length) {
    const db = await getDb();
    const now = new Date();
    await db.collection(EMAILS).insertMany(
      scholarships.map((s) => ({
        admission_no: adm,
        scholarship: s.name,
        link: s.link,
        deadline: s.deadline,
        sent_at: now,
        dry_run: dryRun,
      })),
    );
  }
  return `Saved ${scholarships.length} scholarships for ${adm}.`;
}
