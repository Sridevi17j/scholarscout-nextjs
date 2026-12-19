import type { AgentEvent, Match } from "@/lib/types";

type DoneEvent = Extract<AgentEvent, { type: "done" }>;

function daysLeft(d: string): number | null {
  const t = new Date(d + "T23:59:59+05:30");
  return isNaN(+t) ? null : Math.ceil((+t - Date.now()) / 86400000);
}
function fmtDate(d: string): string {
  const t = new Date(d + "T00:00:00+05:30");
  return isNaN(+t) ? "" : t.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
}
function maskEmail(e?: string): string {
  if (!e || !e.includes("@")) return "your college email";
  const [u, d] = e.split("@");
  return u.slice(0, 2) + "•••@" + d;
}
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : "#");

function Card({ m, i }: { m: Match; i: number }) {
  const left = daysLeft(m.deadline);
  const reasons = m.reasons.filter((r) => !/last date/i.test(r)).map((r) => r.replace(/\s*\((needs|open to)[^)]*\)/, ""));
  return (
    <article className="animate-rise relative flex flex-col overflow-hidden rounded-[20px] border border-line bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-card" style={{ animationDelay: `${i * 90}ms` }}>
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-gold to-gold2" />
      <div className="flex items-start gap-2.5">
        <h3 className="flex-1 font-serif text-[18.5px] leading-snug font-semibold">{m.name}</h3>
        {left !== null && (
          <span className={`flex-none rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${left <= 10 ? "bg-rust-soft text-rust" : "bg-gold-soft text-[#8A6412]"}`}>
            {left <= 0 ? "Closes today" : left === 1 ? "1 day left" : `${left} days left`}
          </span>
        )}
      </div>
      {m.emailed_before && <div className="mt-1.5 text-[13px] font-semibold text-leaf">✓ Emailed to you earlier</div>}
      <div className="mt-3.5 mb-0.5 font-serif text-[26px] font-bold">{m.amount}</div>
      <div className="text-[13px] text-muted">{fmtDate(m.deadline) ? `Apply by ${fmtDate(m.deadline)}` : "No fixed last date: confirm it on the official page"}</div>
      {reasons.length > 0 && (
        <div className="mt-4 flex-1 rounded-[14px] bg-[#F7F4EC] p-3.5">
          <b className="mb-2 block text-xs tracking-wider text-muted uppercase">Why you qualify</b>
          <ul className="flex flex-wrap gap-1.5">
            {reasons.map((r) => (
              <li key={r} className="rounded-[10px] border border-[#E3EDE6] bg-white px-2.5 py-1 text-[12.8px] text-leaf">{r}</li>
            ))}
          </ul>
        </div>
      )}
      <a href={safeUrl(m.link)} target="_blank" rel="noopener noreferrer" className="mt-4 flex items-center justify-center gap-2 rounded-[13px] bg-ink p-3 text-[15px] font-semibold text-white transition hover:bg-ink2">
        Apply on the official site ↗
      </a>
    </article>
  );
}

export default function Results({ result, onAgain }: { result: DoneEvent; onAgain: () => void }) {
  const first = (result.student?.name || "").split(" ")[0] || "there";
  const n = result.matches.length;
  const emailed = Boolean(result.email?.body);
  const earlier = result.outcome === "Already emailed earlier";

  return (
    <div>
      {n ? (
        <>
          <div className="animate-rise mb-6 flex flex-wrap items-end gap-5">
            <div>
              <h2 className="font-serif text-[clamp(28px,3.6vw,40px)] leading-tight font-semibold tracking-tight">
                {first}, you qualify for <em className="text-[#B7852A]">{n} scholarship{n === 1 ? "" : "s"}</em>
              </h2>
              <p className="mt-1.5 text-muted">All open right now, checked against your college record.</p>
            </div>
            {(emailed || earlier) && (
              <div className={`flex items-center gap-2.5 rounded-[14px] px-4 py-3 text-sm font-semibold md:ml-auto ${emailed && result.dry_run ? "bg-gold-soft text-[#8A6412]" : "bg-leaf-soft text-leaf"}`}>
                <i className="text-xl not-italic">{emailed && result.dry_run ? "📝" : "📬"}</i>
                <div>
                  {emailed ? (result.dry_run ? "Email ready (dry run, not sent)" : `Sent to ${maskEmail(result.student?.email)}`) : "Already in your inbox"}
                  <br />
                  <span className="font-medium opacity-80">{emailed ? (result.dry_run ? "Preview it below" : "Check your inbox for the full list") : "We emailed you these earlier"}</span>
                </div>
              </div>
            )}
          </div>
          <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(310px,1fr))]">
            {result.matches.map((m, i) => (
              <Card key={m.link + m.name} m={m} i={i} />
            ))}
          </div>
        </>
      ) : (
        <div className="animate-rise rounded-[20px] border border-dashed border-[#D8CFBB] bg-white p-11 text-center">
          <div className="text-[46px]">🌱</div>
          <h3 className="mt-2.5 mb-1.5 font-serif text-2xl font-semibold">Nothing new for you right now, {first}</h3>
          <p className="mx-auto max-w-[460px] text-muted">
            No open scholarship fits your profile today. New scholarships open often, so check again next month.
          </p>
        </div>
      )}

      {result.email && result.dry_run && (
        <details className="mt-6 rounded-[18px] border border-line bg-white px-5 py-1.5">
          <summary className="cursor-pointer py-3.5 font-semibold text-ink2">📝 Preview the email (dry run: SEND_EMAILS=false)</summary>
          <pre className="mb-4 overflow-x-auto rounded-xl bg-[#F7F4EC] p-4 text-[13px] whitespace-pre-wrap">{`To: ${result.email.to ?? ""}\nSubject: ${result.email.subject}\n\n${result.email.body}`}</pre>
        </details>
      )}

      {result.skipped.length > 0 && (
        <details className="mt-6 rounded-[18px] border border-line bg-white px-5 py-1.5">
          <summary className="cursor-pointer py-3.5 font-semibold text-ink2">
            🔎 We also checked {result.skipped.length} other scholarship{result.skipped.length === 1 ? "" : "s"} that don&apos;t fit you yet
          </summary>
          <ul className="mb-4 grid gap-2">
            {result.skipped.map((s) => (
              <li key={s} className="rounded-xl bg-[#F7F4EC] px-3.5 py-2.5 text-sm text-[#5C655F]">{s}</li>
            ))}
          </ul>
        </details>
      )}

      <button onClick={onAgain} className="mx-auto mt-8 block rounded-full border border-line bg-white px-5 py-3 text-[14.5px] font-semibold hover:border-[#cbbd9f]">
        Check another admission number
      </button>
    </div>
  );
}
