import type { AgentEvent } from "@/lib/types";

// Which friendly stage each tool belongs to (the student never sees tool names)
export const STAGE_OF: Record<string, number> = {
  get_student: 0,
  get_saved_scholarships: 1,
  search_web: 1,
  read_page: 1,
  save_scholarship: 1,
  check_eligibility: 2,
  send_email: 3,
};
const STAGES = ["Opening your college record", "Searching trusted scholarship portals", "Checking every rule against your profile", "Emailing you the results"];
const FACES = ["🪪", "🔍", "⚖️", "✉️"];

export default function Working({
  admissionNo,
  events,
  student,
}: {
  admissionNo: string;
  events: AgentEvent[];
  student: { name: string; course: string; department: string; year: number } | null | undefined;
}) {
  let stage = 0;
  for (const e of events) if ((e.type === "start" || e.type === "node") && e.node in STAGE_OF) stage = Math.max(stage, STAGE_OF[e.node]);
  const offset = 565 - (565 * (stage + 0.5)) / STAGES.length;

  return (
    <section className="animate-rise grid items-center justify-items-center gap-10 rounded-3xl border border-line bg-white p-8 text-center shadow-card md:grid-cols-[200px_1fr] md:justify-items-start md:p-10 md:text-left">
      <div className="relative grid h-[200px] w-[200px] place-items-center">
        <svg viewBox="0 0 200 200" className="absolute inset-0 -rotate-90">
          <defs>
            <linearGradient id="g" x1="0" x2="1">
              <stop offset="0" stopColor="#D9A441" />
              <stop offset="1" stopColor="#2F7D55" />
            </linearGradient>
          </defs>
          <circle cx="100" cy="100" r="90" fill="none" strokeWidth="10" stroke="#F0EADC" />
          <circle cx="100" cy="100" r="90" fill="none" strokeWidth="10" stroke="url(#g)" strokeLinecap="round" strokeDasharray="565" strokeDashoffset={offset} style={{ transition: "stroke-dashoffset .8s ease" }} />
        </svg>
        <div className="animate-bob text-[52px]">{FACES[stage]}</div>
      </div>
      <div>
        <h2 className="mb-1 font-serif text-[28px] leading-tight font-semibold">
          {student ? `Hi ${student.name.split(" ")[0]} 👋` : `Looking up ${admissionNo}…`}
        </h2>
        <p className="mb-5 text-[15px] text-muted">
          {student ? `${student.course} ${student.department} · Year ${student.year}. Finding scholarships that fit you…` : "This takes one to three minutes."}
        </p>
        <ol className="grid gap-3">
          {STAGES.map((s, i) => (
            <li key={s} className={`flex items-center gap-3.5 text-[15.5px] transition ${i < stage ? "text-ink2" : i === stage ? "font-semibold text-ink" : "text-[#A49E91]"}`}>
              <span
                className={`grid h-7 w-7 flex-none place-items-center rounded-full border-2 text-[13px] ${
                  i < stage ? "border-leaf bg-leaf font-bold text-white" : i === stage ? "animate-spin border-gold border-r-transparent bg-white" : "border-[#E6DFCF] bg-white"
                }`}
              >
                {i < stage ? "✓" : ""}
              </span>
              {s}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
