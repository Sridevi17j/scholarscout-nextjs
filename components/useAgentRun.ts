"use client";
// Calls POST /api/find and reads the server-sent events (see spec.md, "API contract").
import { useCallback, useRef, useState } from "react";
import type { AgentEvent } from "@/lib/types";

export type RunStatus = "idle" | "running" | "done" | "not_found" | "error";
type DoneEvent = Extract<AgentEvent, { type: "done" }>;
type NodeEvent = Extract<AgentEvent, { type: "node" }>;

export function useAgentRun() {
  const [status, setStatus] = useState<RunStatus>("idle");
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [result, setResult] = useState<DoneEvent | null>(null);
  const [student, setStudent] = useState<NodeEvent["student"] | null>(null);
  const [error, setError] = useState<string>("");
  const abort = useRef<AbortController | null>(null);

  const run = useCallback(async (admissionNo: string) => {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setStatus("running");
    setEvents([]);
    setResult(null);
    setStudent(null);
    setError("");
    let notFound = false;
    try {
      const res = await fetch("/api/find", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admission_no: admissionNo }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        setError(j.error || `Request failed (${res.status})`);
        setStatus("error");
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let finished = false;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const p of parts) {
          if (!p.startsWith("data: ")) continue;
          const ev = JSON.parse(p.slice(6)) as AgentEvent;
          setEvents((list) => [...list, ev]);
          if (ev.type === "node" && ev.node === "get_student") {
            if (ev.student) setStudent(ev.student);
            else if (ev.log.some((l) => l.startsWith("x "))) notFound = true;
          }
          if (ev.type === "done") {
            finished = true;
            setResult(ev);
            setStatus(notFound || !ev.student ? "not_found" : "done");
          }
          if (ev.type === "error") {
            finished = true;
            setError(ev.message);
            setStatus("error");
          }
        }
      }
      if (!finished) {
        setError("The connection closed before the agent finished (time limit?). Try again.");
        setStatus("error");
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(String(e));
      setStatus("error");
    }
  }, []);

  const reset = useCallback(() => {
    abort.current?.abort();
    setStatus("idle");
    setEvents([]);
    setResult(null);
    setStudent(null);
    setError("");
  }, []);

  return { status, events, result, student, error, run, reset };
}
