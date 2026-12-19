"use client";
import { useState } from "react";

const ADM = /^\d{2}[A-Z]{2,4}\d{3}$/;
const DEMO = ["23CSE001", "22MEC004", "24AID006", "22CSE009"];

export default function Hero({ busy, onSubmit }: { busy: boolean; onSubmit: (adm: string) => void }) {
  const [adm, setAdm] = useState("");
  const [err, setErr] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = adm.trim().toUpperCase();
    setAdm(v);
    if (!ADM.test(v)) {
      setErr("That doesn't look like an admission number. It should look like 23CSE001.");
      return;
    }
    onSubmit(v);
  }

  return (
    <header className="relative overflow-hidden bg-ink px-6 pt-32 pb-36 text-center text-white">
      <div className="pointer-events-none absolute -top-32 -left-20 h-[340px] w-[340px] rounded-full bg-gold opacity-35 blur-[60px]" />
      <div className="pointer-events-none absolute right-[6%] -bottom-32 h-[260px] w-[260px] rounded-full bg-[#5BB28A] opacity-35 blur-[60px]" />
      <nav className="absolute inset-x-0 top-0 flex items-center gap-3 px-6 py-5 md:px-11">
        <div className="grid h-[38px] w-[38px] place-items-center rounded-[11px] bg-gradient-to-br from-gold to-gold2 text-lg">🎓</div>
        <b className="font-serif text-[21px]">ScholarScout</b>
        <span className="ml-auto hidden text-[13px] text-white/70 md:block">Free for every student · No forms to fill</span>
      </nav>
      <div className="relative">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-[13px] font-semibold text-[#F7E3B5]">
          ✦ Scholarships open right now, for Tamil Nadu engineering students
        </span>
        <h1 className="mx-auto mt-6 mb-4 max-w-[900px] font-serif text-[clamp(38px,5.6vw,66px)] leading-[1.05] font-semibold tracking-tight">
          Every scholarship you <em className="text-gold2">deserve</em>, found in one minute.
        </h1>
        <p className="mx-auto max-w-[600px] text-lg text-[#D5E1DA]">
          Enter your admission number. We check your college record against every open scholarship and email you the ones you qualify for.
        </p>
        <form onSubmit={submit} autoComplete="off" className="mx-auto mt-10 flex max-w-[620px] flex-col gap-2 rounded-[20px] bg-white p-2 shadow-[0_20px_60px_#0007] sm:flex-row">
          <input
            value={adm}
            onChange={(e) => {
              setAdm(e.target.value);
              setErr("");
            }}
            maxLength={12}
            placeholder="23CSE001"
            aria-label="Admission number"
            className="min-w-0 flex-1 bg-transparent px-4 py-3 text-center font-mono text-[22px] font-semibold tracking-[3px] text-ink uppercase outline-none placeholder:text-[#B9B4A8] sm:text-left"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-[14px] bg-gradient-to-br from-gold to-gold2 px-6 py-4 font-semibold whitespace-nowrap text-ink transition hover:brightness-105 disabled:cursor-wait disabled:opacity-60"
          >
            {busy ? "Searching…" : "Find my scholarships"}
          </button>
        </form>
        {err && <div className="mx-auto mt-3 max-w-[620px] text-sm text-[#FFD3CB]">{err}</div>}
        <div className="mt-4 text-[13.5px] text-[#B9CCC1]">
          Demo students:{" "}
          {DEMO.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                setAdm(d);
                setErr("");
              }}
              className="m-1 rounded-full border border-white/20 bg-white/10 px-3 py-1 font-mono text-[12.5px] text-white hover:bg-white/20"
            >
              {d}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
