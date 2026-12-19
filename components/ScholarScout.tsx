"use client";
import { useEffect, useRef, useState } from "react";
import type { AppConfig } from "@/lib/types";
import Hero from "./Hero";
import Results from "./Results";
import Timeline from "./Timeline";
import TrustStrip from "./TrustStrip";
import Working from "./Working";
import { useAgentRun } from "./useAgentRun";

export default function ScholarScout() {
  const { status, events, result, student, error, run, reset } = useAgentRun();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [adm, setAdm] = useState("");
  const [behind, setBehind] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then(setConfig)
      .catch(() => {});
  }, []);

  function start(a: string) {
    setAdm(a);
    run(a);
    setTimeout(() => mainRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  return (
    <>
      <Hero busy={status === "running"} onSubmit={start} />
      <TrustStrip config={config} />
      <main ref={mainRef} className="mx-auto max-w-[1080px] scroll-mt-5 px-6 pt-10 pb-20">
        {status !== "idle" && (
          <label className="mb-4 flex cursor-pointer items-center justify-end gap-2 text-sm text-muted">
            <input type="checkbox" checked={behind} onChange={(e) => setBehind(e.target.checked)} className="accent-[#2F7D55]" />
            Behind the scenes
          </label>
        )}
        {status === "running" && <Working admissionNo={adm} events={events} student={student} />}
        {status === "done" && result && <Results result={result} onAgain={reset} />}
        {status === "not_found" && (
          <div className="animate-rise rounded-[20px] border border-[#F0CFC8] bg-white p-8 text-center">
            <div className="text-[40px]">🧐</div>
            <h3 className="my-1.5 font-serif text-[22px] font-semibold">We couldn&apos;t find {adm}</h3>
            <p className="text-muted">Check the number on your ID card, or ask your college office if your record is up to date.</p>
          </div>
        )}
        {status === "error" && (
          <div className="animate-rise rounded-[20px] border border-[#F0CFC8] bg-white p-8 text-center">
            <div className="text-[40px]">😕</div>
            <h3 className="my-1.5 font-serif text-[22px] font-semibold">Something went wrong on our side</h3>
            <p className="text-muted">Please try again in a minute.</p>
            <p className="mt-3 font-mono text-xs break-words text-rust">{error}</p>
          </div>
        )}
        {behind && status !== "idle" && <Timeline events={events} />}
      </main>
      <footer className="px-6 pb-10 text-center text-[13px] text-muted">
        ScholarScout never asks for OTPs, passwords or bank details. Always apply on the official portal.
      </footer>
    </>
  );
}
