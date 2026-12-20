// "Behind the scenes": every tool the agent picked, with the real tool names (for the workshop demo).
import type { AgentEvent } from "@/lib/types";

const ICON: Record<string, string> = {
  get_student: "🍃",
  get_saved_scholarships: "🍃",
  save_scholarship: "🍃",
  search_web: "🔎",
  read_page: "📄",
  check_eligibility: "⚖️",
  send_email: "📬",
};
const MCP = new Set(["get_student", "get_saved_scholarships", "save_scholarship"]);

export default function Timeline({ events }: { events: AgentEvent[] }) {
  const brains = events.filter((e): e is Extract<AgentEvent, { type: "brain" }> => e.type === "brain").map((e) => e.model);
  const nodes = events.filter((e): e is Extract<AgentEvent, { type: "node" }> => e.type === "node");
  const waits = events.filter((e): e is Extract<AgentEvent, { type: "wait" }> => e.type === "wait");
  return (
    <section className="mt-8 rounded-[20px] border border-line bg-white p-5 shadow-card">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="font-serif text-lg font-semibold">Behind the scenes</h3>
        {brains.length > 0 && <span className="rounded-full bg-gold-soft px-2.5 py-1 text-xs font-semibold text-[#8A6412]">Brain used: {brains.join(" → ")}</span>}
      </div>
      {waits.length > 0 && (
        <p className="mb-2 text-xs text-muted">
          ⏳ Waited {waits.reduce((t, w) => t + w.seconds, 0)} s in total for the free LLM rate limit ({waits.length}×)
        </p>
      )}
      {nodes.length === 0 && <p className="text-sm text-muted">Waiting for the first tool call…</p>}
      <ol className="grid gap-2.5">
        {nodes.map((n, i) => (
          <li key={i} className="animate-rise rounded-xl border border-line bg-[#FCFAF5] p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              <span>{ICON[n.node] ?? "🔧"}</span>
              <code className="rounded bg-ink px-1.5 py-0.5 text-xs text-white">{n.node}</code>
              {MCP.has(n.node) && <span className="rounded-full bg-leaf-soft px-2 py-0.5 text-[11px] text-leaf">via MCP</span>}
              {n.node === "send_email" && <span className="rounded-full bg-gold-soft px-2 py-0.5 text-[11px] text-[#8A6412]">guardrail checked</span>}
            </div>
            <ul className="mt-1.5 grid gap-0.5 text-[13px]">
              {n.log.map((l, j) => (
                <li key={j} className={l.startsWith("x ") ? "text-rust" : l.startsWith("✓") ? "text-leaf" : "text-[#4c5650]"}>
                  {l}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
