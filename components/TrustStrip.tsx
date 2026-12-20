import type { AppConfig } from "@/lib/types";

const ITEMS = [
  { icon: "🪪", title: "Just your admission number", text: "Your course, CGPA and income are already in your college record." },
  { icon: "🔍", title: "Only trusted portals", text: "Government and verified sites. Never fake or expired listings." },
  { icon: "✉️", title: "Straight to your inbox", text: "With the amount, last date and why you qualify." },
];

function Badge({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${ok ? "bg-leaf-soft text-leaf" : "bg-gold-soft text-[#8A6412]"}`}>
      {children}
    </span>
  );
}

export default function TrustStrip({ config }: { config: AppConfig | null }) {
  return (
    <section className="relative z-10 mx-auto -mt-14 max-w-[1080px] px-6">
      <div className="grid overflow-hidden rounded-[20px] border border-line bg-white shadow-card md:grid-cols-3">
        {ITEMS.map((it, i) => (
          <div key={it.title} className={`flex items-start gap-3.5 p-6 ${i ? "border-line max-md:border-t md:border-l" : ""}`}>
            <i className="grid h-[42px] w-[42px] flex-none place-items-center rounded-xl bg-gold-soft text-xl not-italic">{it.icon}</i>
            <div>
              <b className="mb-0.5 block font-serif text-[16.5px] font-semibold">{it.title}</b>
              <span className="text-[13.5px] text-muted">{it.text}</span>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-5 text-center text-[13px] text-muted">
        We search <b className="text-ink2">National Scholarship Portal</b> · <b className="text-ink2">AICTE</b> ·{" "}
        <b className="text-ink2">Tamil Nadu Government</b> · <b className="text-ink2">Buddy4Study</b>
      </p>
      {config && (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Badge ok={config.db}>🍃 MongoDB (MCP): {config.db ? "Connected" : "not set"}</Badge>
          <Badge ok={config.search === "live"}>🔎 Web search: {config.search === "live" ? "Live" : "saved only"}</Badge>
          <Badge ok={config.email === "gmail"}>📬 Email: {config.email === "gmail" ? "Gmail" : "Dry run"}</Badge>
          <Badge ok={config.llm.ready}>🧠 LLM: {config.llm.ready ? config.llm.models[0]?.replace(":", " · ") : "no key"}</Badge>
        </div>
      )}
    </section>
  );
}
