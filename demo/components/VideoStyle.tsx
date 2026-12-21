"use client";
// "Video style": one slider per control (the desk), and "Advanced settings", every real setting behind the sliders
// on one view ("Behind the scenes" too, for the owner). Everything starts at today's value, and only what somebody
// moves is sent with the next run. A slider position is only a few real settings (lib/presets.ts).
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CONTROLS, inUse, say, step, usual, waitsFor, type Changed, type Control, type Setting, type Value } from "@/lib/settings";
import { PRESETS, moveTo, offered, positionOf, touched, usualOf } from "@/lib/presets";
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

// The control's own colour (--k1 .. --k11 in globals.css).
const colour = (c: Control) => ({ "--k": `var(--k${c.number})` }) as CSSProperties;

// One upright slider on wide screens, one row on a phone (the styles decide). It snaps to the control's positions.
function Fader({ c, changed, used, locked, onChange, onFine }: {
  c: Control;
  changed: Changed;
  used: Changed;
  locked?: Record<string, string>;
  onChange: (c: Changed) => void;
  onFine: () => void;
}) {
  const all = PRESETS[c.id];
  const ids = touched(c.id, locked);
  const here = offered(c.id, locked); // the notches, by their place in PRESETS
  const list = here.map((i) => all[i]);
  const n = list.length;
  const pos = positionOf(c.id, changed, locked);
  const at = here.indexOf(pos); // -1: Custom
  const u = here.indexOf(usualOf(c.id));
  const custom = at < 0;
  // Set another way under Advanced settings: the knob sits between two notches, and moving it picks one.
  const value = custom ? (u < n - 1 ? u + 0.5 : u - 0.5) : at;
  const shown = custom ? "Custom" : list[at].name;
  // What the slider position does not explain counts as fine-tuning.
  const k = c.settings.filter((s) => s.id in used && (custom || !ids.includes(s.id))).length;
  const lockText = [...new Set(all.flatMap((p) => Object.keys(p.values)))].map((id) => locked?.[id]).filter(Boolean).join(" ");
  const first = ids.length ? waitsFor(ids[0], changed) : null;
  const waits = first && ids.every((id) => waitsFor(id, changed)) ? `Not in use while "${first.name}" is off.` : "";
  // nothing to move: everything it writes is decided elsewhere on the page, or waits for a switch that is off
  const dead = ids.length === 0 || n < 2 || Boolean(waits);
  const pick = (v: number) => {
    const i = Math.min(n - 1, Math.max(0, Math.round(v)));
    onChange(moveTo(c.id, here[i], changed, locked));
  };
  return (
    <div className={`ch ${at !== u ? "moved" : ""} ${custom ? "custom" : ""} ${dead ? "dim" : ""}`} style={colour(c)} title={[waits, lockText].filter(Boolean).join(" ") || undefined}>
      <span className="strip">
        {c.number}
        <b>{c.name}</b>
      </span>
      <span className="scr" aria-hidden="true">{shown}</span>
      <div className="slot">
        <input
          type="range"
          className="fader"
          min={0}
          max={n - 1}
          step={custom ? "any" : 1}
          value={value}
          disabled={dead}
          style={{ "--v": n > 1 ? value / (n - 1) : 0 } as CSSProperties}
          aria-label={c.name}
          aria-valuetext={shown}
          onChange={(e) => pick(+e.target.value)}
          onClick={(e) => {
            // letting go where the knob already sits sends no change, so a Custom slider also listens for the click
            if (custom && !Number.isInteger(+e.currentTarget.value)) pick(+e.currentTarget.value);
          }}
        />
        <span className="marks" aria-hidden="true">
          {list
            .map((p, i) => (
              <i key={p.name} className={i === u ? "u" : ""}>
                {p.name}
              </i>
            ))
            .reverse()}
        </span>
      </div>
      <button type="button" className="solo" aria-label={`Fine-tune ${c.name}${k ? `, ${k} changed` : ""}`} onClick={onFine}>
        {k ? `Fine · ${k}` : "Fine"}
      </button>
    </div>
  );
}

export default function VideoStyle({
  changed,
  onChange,
  runs,
  owner,
  locked,
  intro,
  footer,
  onAdvanced,
  children,
}: {
  changed: Changed;
  onChange: (c: Changed) => void;
  runs: RunSummary[] | null;
  owner?: boolean; // shows the AI bill and "Behind the scenes"
  locked?: Record<string, string>; // settings something else on the page decides, and what
  intro?: string; // what moving a control does here; the usual text is about the next run
  footer?: ReactNode; // right under the sliders (for example the Start button); not shown in Advanced settings
  onAdvanced?: (open: boolean) => void; // told when Advanced settings opens and closes, so a page can hide what is around it
  children?: ReactNode; // the owner's own options, always at the end
}) {
  const used = inUse(changed);
  const n = Object.keys(used).length;
  const shown = CONTROLS.filter((c) => owner || c.id !== "behind"); // "Behind the scenes": the owner's page only
  const desk = shown.filter((c) => PRESETS[c.id]?.length);
  // null: the sliders. A number: Advanced settings, at that control's section (0 is the top).
  const [advanced, setAdvanced] = useState<number | null>(null);
  const root = useRef<HTMLElement>(null);
  const deskY = useRef(0);
  const returning = useRef(false);

  const open = (at: number) => {
    if (advanced === null) deskY.current = window.scrollY;
    setAdvanced(at);
    onAdvanced?.(true);
  };
  const back = () => {
    returning.current = true;
    setAdvanced(null);
    onAdvanced?.(false);
  };
  // After the view is drawn: go to the section asked for, or back to where the sliders were.
  // Only a change of view scrolls, never a moved setting.
  useEffect(() => {
    if (advanced !== null) {
      const el = advanced ? document.getElementById(`adv-${advanced}`) : root.current;
      el?.scrollIntoView({ block: "start" });
    } else if (returning.current) {
      returning.current = false;
      window.scrollTo(0, deskY.current);
    }
  }, [advanced]);

  const move = (s: Setting, v: Value) => {
    const next = { ...changed };
    if (v === s.default) delete next[s.id];
    else next[s.id] = v;
    onChange(next);
  };
  const reset = (
    <button type="button" className="solo" disabled={!Object.keys(changed).length} onClick={() => onChange({})}>
      Back to usual
    </button>
  );

  return (
    <section className="style vstyle" ref={root} aria-label="Video style">
      {advanced === null ? (
        <>
          <div className="gh">
            <h3>Video style</h3>
          </div>
          <div className="desk" role="group" aria-label="Video style sliders">
            <div className="ch master">
              <span className="strip">
                <b>All sliders</b>
              </span>
              <span className="scr" role="status">{n ? `${n} changed` : "All usual"}</span>
              {reset}
            </div>
            {desk.map((c) => (
              <Fader key={c.id} c={c} changed={changed} used={used} locked={locked} onChange={onChange} onFine={() => open(c.number)} />
            ))}
          </div>
          <p className="muted vsnote">
            {intro ??
              "For the next run you start from this page. Leave everything alone and the run builds the video exactly as it does today. What the script asks for always wins."}
          </p>
          {footer}
          <p className="adv">
            <button type="button" className="ul" onClick={() => open(0)}>
              Advanced settings
            </button>
          </p>
        </>
      ) : (
        <div className="advview">
          <div className="navbar">
            <button type="button" className="link" onClick={back}>
              ← Back
            </button>
            <button type="button" className="link" disabled={!Object.keys(changed).length} onClick={() => onChange({})}>
              Back to defaults
            </button>
          </div>
          <h2>Advanced settings</h2>
          <p className="muted">
            Every setting behind the sliders, in the same order. Each starts at today&apos;s value. {intro ?? "What the script asks for always wins."}
          </p>
          <nav className="toc" aria-label="Jump to">
            {shown.map((c) => (
              <button
                key={c.id}
                type="button"
                className="chip"
                style={colour(c)}
                onClick={() => {
                  setAdvanced(c.number);
                  document.getElementById(`adv-${c.number}`)?.scrollIntoView({ block: "start" });
                }}
              >
                <i className="kd" />
                {c.name}
              </button>
            ))}
          </nav>
          {shown.map((c) => {
            const here = c.settings.filter((s) => s.id in used).length;
            const list = PRESETS[c.id];
            const at = list?.length ? positionOf(c.id, changed, locked) : null;
            return (
              <section key={c.id} id={`adv-${c.number}`} className={`fsec ${advanced === c.number ? "hl" : ""} ${here ? "moved" : ""}`} style={colour(c)} aria-labelledby={`control-${c.id}`}>
                <div className="gh">
                  <h3 id={`control-${c.id}`}>
                    <i className="kd" />
                    {c.name}
                    <span className="fv">{at === null ? "· only you see these" : `· slider at ${at < 0 ? "Custom" : list[at].name}`}</span>
                  </h3>
                  {here > 0 && <span className="fv">{here} changed</span>}
                </div>
                <div className="list">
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
                </div>
              </section>
            );
          })}
          <p className="adv">
            <button type="button" className="ul" onClick={back}>
              Back to the sliders
            </button>
          </p>
        </div>
      )}
      {children}
    </section>
  );
}
