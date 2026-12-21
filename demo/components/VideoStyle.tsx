"use client";
// "Video style": the ten controls (and "Behind the scenes" for the owner), drawn from the settings list. Everything starts at today's value, and
// only what somebody moves is sent with the next run.
import type { CSSProperties, ReactNode } from "react";
import { CONTROLS, inUse, say, step, usual, waitsFor, type Changed, type Setting, type Value } from "@/lib/settings";
import type { RunSummary } from "@/lib/types";
import { ago, nice } from "./util";

// Where a value sits along its slider, from 0 to 1 (the styles turn it into a place).
const along = (s: Setting, v: number) => (v - s.min!) / (s.max! - s.min!);

function Slider({ s, value, off, onMove }: { s: Setting; value: number; off: boolean; onMove: (v: Value) => void }) {
  const tito = usual(s.id);
  return (
    <>
      <input
        type="range"
        id={s.id}
        min={s.min}
        max={s.max}
        step={step(s)}
        value={value}
        disabled={off}
        aria-valuetext={say(s, value)}
        onChange={(e) => onMove(+Number(e.target.value).toFixed(4))}
      />
      <div className="ticks" aria-hidden="true">
        {tito && <i className="band" style={{ "--at": along(s, tito.low), "--to": along(s, tito.high) } as CSSProperties} />}
        <i className="mark" style={{ "--at": along(s, s.default as number) } as CSSProperties} />
      </div>
      <p className="marks">
        <span className="t">Today: {say(s, s.default)}</span>
        {tito && (
          <span className="p">
            Tito&apos;s published videos: {say(s, tito.low)} to {say(s, tito.high)} ({tito.what}; {tito.videos} videos measured)
          </span>
        )}
      </p>
    </>
  );
}

function Row({ s, changed, locked, onMove }: { s: Setting; changed: Changed; locked?: string; onMove: (v: Value) => void }) {
  const value = changed[s.id] ?? s.default;
  const first = waitsFor(s.id, changed);
  const off = Boolean(first || locked);
  const moved = !off && value !== s.default;
  return (
    <div className={`set ${off ? "off" : ""} ${moved ? "moved" : ""}`}>
      <div className="top2">
        {s.kind === "choice" ? <span id={`${s.id}-name`} className="sname">{s.name}</span> : <label htmlFor={s.id} className="sname">{s.name}</label>}
        {s.kind === "switch" && (
          <input type="checkbox" role="switch" className="switch" id={s.id} checked={value === true} disabled={off} onChange={(e) => onMove(e.target.checked)} />
        )}
        {s.kind === "number" && <span className="sval">{say(s, value)}</span>}
        {s.kind === "colour" && (
          <input type="color" id={s.id} value={`#${String(value).slice(2)}`} disabled={off} onChange={(e) => onMove(`0x${e.target.value.slice(1)}`)} />
        )}
      </div>
      {s.kind === "number" && <Slider s={s} value={value as number} off={off} onMove={onMove} />}
      {s.kind === "choice" && (
        <div className="seg" role="radiogroup" aria-labelledby={`${s.id}-name`}>
          {s.choices!.map((c) => (
            <label key={String(c.value)} className={c.value === value ? "on" : ""}>
              <input type="radio" name={s.id} checked={c.value === value} disabled={off} onChange={() => onMove(c.value)} />
              {c.name}
              {c.value === s.default && <small>today</small>}
            </label>
          ))}
        </div>
      )}
      {s.kind === "switch" && <p className="marks"><span className="t">Today: {say(s, s.default)}</span></p>}
      <p className="why">
        {first ? `Not in use while "${first.name}" is off. ` : ""}
        {locked ? `${locked} ` : ""}
        {s.plain}
      </p>
    </div>
  );
}

// The real AI bill of the newest finished run whose machine is still on; the bill is kept on that machine.
function Bill({ runs }: { runs: RunSummary[] | null }) {
  if (!runs) return null;
  const last = runs.find((r) => r.aiDollars != null);
  return (
    <p className="bill">
      {last
        ? `Real AI bill of the newest finished run that is still awake: $${last.aiDollars!.toFixed(2)} (${nice(last.title || last.name)}, started ${ago(last.createdAt)}).`
        : "The last run's AI bill cannot be shown right now: it is kept on the run's machine, and no finished run's machine is awake."}
    </p>
  );
}

export default function VideoStyle({
  changed,
  onChange,
  runs,
  owner,
  locked,
  intro,
  children,
}: {
  changed: Changed;
  onChange: (c: Changed) => void;
  runs: RunSummary[] | null;
  owner?: boolean; // shows the AI bill
  locked?: Record<string, string>; // settings something else on the page decides, and what
  intro?: string; // what moving a control does here; the usual text is about the next run
  children?: ReactNode; // "Advanced", on the owner's page only
}) {
  const used = inUse(changed);
  const n = Object.keys(used).length;
  const move = (s: Setting, v: Value) => {
    const next = { ...changed };
    if (v === s.default) delete next[s.id];
    else next[s.id] = v;
    onChange(next);
  };
  return (
    <details className="card fold style">
      <summary>
        Video style
        <span className="muted">{n ? `${n} changed from today's value${n === 1 ? "" : "s"}` : "everything at today's values"}</span>
      </summary>
      <div className="stylehead">
        <p className="muted">
          {intro ??
            "For the next run you start from this page. Leave everything alone and the run builds the video exactly as it does today. What the script asks for always wins."}
        </p>
        <button type="button" className="btn subtle" disabled={!Object.keys(changed).length} onClick={() => onChange({})}>
          Back to defaults
        </button>
      </div>
      <div className="controls">
        {CONTROLS.filter((c) => owner || c.id !== "behind").map((c) => {   // "Behind the scenes": the owner's page only
          const here = c.settings.filter((s) => s.id in used).length;
          return (
            <section key={c.id} className={`control ${here ? "moved" : ""}`} aria-labelledby={`control-${c.id}`}>
              <h3 id={`control-${c.id}`}>
                <span className="num">{c.number}</span> {c.name}
                {here > 0 && <span className="tag">changed</span>}
              </h3>
              {c.settings.map((s) => (
                <Row key={s.id} s={s} changed={changed} locked={locked?.[s.id]} onMove={(v) => move(s, v)} />
              ))}
              {c.id === "director" && owner && <Bill runs={runs} />}
              {c.notBuilt.map((x) => (
                <div key={x} className="set off">
                  <div className="top2">
                    <span className="sname">{c.settings.length ? x : "Nothing to set here yet"}</span>
                    <span className="tag">not built yet</span>
                  </div>
                </div>
              ))}
            </section>
          );
        })}
      </div>
      {children}
    </details>
  );
}
