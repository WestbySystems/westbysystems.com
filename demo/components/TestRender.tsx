"use client";
// Render one to five minutes of the planned video and watch it here, before (or after) the whole draft is made.
// The part is picked on the bar above or with the slider; the machine moves each end to the nearest cut.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { compared, inUse, say, CONTROLS } from "@/lib/settings";
import { TEST_LONGEST, TEST_SHORTEST, thumbKey } from "@/lib/tests";
import type { CutView, Pick, TestRender as One } from "@/lib/types";
import { api } from "./util";

export const at = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
export type Window = { from: number; long: number };

// A window that lies inside a video of this length.
export function inside(w: Window, seconds: number): Window {
  const long = Math.min(w.long, seconds);
  return { long, from: Math.max(0, Math.min(w.from, seconds - long)) };
}

const NAMES = new Map(CONTROLS.flatMap((c) => c.settings).map((s) => [s.id, s]));
export function settingWords(settings: One["settings"]): string {
  const moved = Object.entries(inUse(settings || {})).map(([id, v]) => `${NAMES.get(id)!.name}: ${say(NAMES.get(id)!, v)}`);
  return moved.length ? moved.join("; ") : "the usual settings";
}

// One finished test render. The link is fetched when it is needed: it lasts an hour.
export function Player({ run, test, other = false }: { run: string; test: One; other?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setProblem(null);
    api<{ url: string }>(`/api/runs/${run}/test?t=${encodeURIComponent(test.id)}${other ? "&side=other" : ""}`)
      .then((r) => live && setUrl(r.url))
      .catch((e: Error) => live && setProblem(e.message));
    return () => {
      live = false;
    };
  }, [run, test.id, other, tries]);
  if (problem) {
    return (
      <p className="note bad">
        {problem}{" "}
        <button className="btn subtle" onClick={() => setTries(tries + 1)}>Try again</button>
      </p>
    );
  }
  return url ? (
    <video controls preload="metadata" src={url} onError={() => { setUrl(null); setProblem("The video stopped loading."); }} />
  ) : (
    <p className="muted">Loading…</p>
  );
}

export default function TestRender({ run, cut, tests, picks, thumbs, finishedAt, window: w, onWindow, busy, mine, onStarted }: {
  run: string;
  cut: CutView;
  tests: One[];
  picks: Record<string, Pick>;
  thumbs: Record<string, boolean>;
  finishedAt?: string | null; // when the draft was finished; null while there is none
  window: Window;
  onWindow: (w: Window) => void;
  busy: boolean; // the machine is working, or the bar is behind the controls
  mine: boolean;
  onStarted: () => Promise<unknown>;
}) {
  const seconds = cut.seconds;
  const changes = compared(cut.settings, {});
  const [height, setHeight] = useState(720);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const lengths = [60, 120, 180, 240, TEST_LONGEST].filter((s) => s < seconds);
  if (seconds <= TEST_LONGEST) lengths.push(Math.max(1, Math.floor(seconds)));
  const [now, setNow] = useState<Record<string, boolean | null>>({}); // pressed on this page, before the run is asked again
  const said = (key: string) => (key in now ? now[key] : thumbs[key] ?? null);
  const part = thumbKey(null, w.from, w.from + w.long, finishedAt);
  const running = tests.find((t) => t.state === "running");

  async function start(compare: boolean) {
    setSending(true);
    setProblem(null);
    try {
      await api(`/api/runs/${run}/test`, { method: "POST", body: JSON.stringify({ from: w.from, to: w.from + w.long, height, compare }) });
      await onStarted();
    } catch (e: any) {
      setProblem(e.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="testrender">
      {/* Before the draft, the bar above is headed "Try a part first"; after it, this part says what it is for. */}
      {finishedAt && <h4>Watch a part of it</h4>}
      {mine ? (
        <>
          <p className="hint">
            Pick a part on the bar or with the slider. Only that part is rendered, as a file of its own: the draft and the Premiere
            package stay as they are, and no AI is asked.
          </p>
          <div className="rlist">
            <label className="rrow col">
              <span className="rline"><b>Part</b><span className="rr">{at(w.from)} to {at(w.from + w.long)}</span></span>
              <input type="range" aria-label="Where the part starts" min={0} max={Math.max(0, Math.floor(seconds - w.long))} step={1} value={Math.round(w.from)}
                onChange={(e) => onWindow(inside({ ...w, from: Number(e.target.value) }, seconds))} />
            </label>
            <label className="rrow">
              <b>Length</b>
              <select value={w.long} onChange={(e) => onWindow(inside({ ...w, long: Number(e.target.value) }, seconds))}>
                {lengths.map((s) => (
                  <option key={s} value={s}>{s % 60 === 0 && s >= TEST_SHORTEST ? `${s / 60} minute${s > 60 ? "s" : ""}` : `All of it (${at(s)})`}</option>
                ))}
              </select>
            </label>
            <div className="rrow">
              <b>Picture</b>
              <div className="seg" role="radiogroup" aria-label="Picture">
                {([[360, "360p", "quickest"], [720, "720p", ""], [1080, "1080p", "sharpest"]] as [number, string, string][]).map(([h, name, why]) => (
                  <label key={h} className={height === h ? "on" : ""} title={why || undefined}>
                    <input type="radio" name={`height-${run}`} checked={height === h} onChange={() => setHeight(h)} />
                    {name}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <div className="acts">
            <button className="btn" disabled={busy || sending || Boolean(running)} onClick={() => start(false)}>
              {sending ? "Starting…" : running ? "Rendering…" : `Render ${at(w.from)} to ${at(w.from + w.long)}`}
            </button>
            {cut.compare && changes.length > 0 && !running && (
              <button className="btn" disabled={busy || sending} onClick={() => start(true)}>
                Render it twice: with your changes and without
              </button>
            )}
          </div>
        </>
      ) : (
        tests.length === 0 && <p className="hint">The person who started this run, or the owner, can render a part of it.</p>
      )}
      {problem && <p className="note bad">{problem}</p>}
      {mine && finishedAt && (
        <Thumbs run={run} ask={`The draft from ${at(w.from)} to ${at(w.from + w.long)}:`} about={{ from: w.from, to: w.from + w.long }}
          good={said(part)} onGood={(v) => setNow((n) => ({ ...n, [part]: v }))} key={part} />
      )}
      {tests.map((t, i) => (
        <TestItem key={t.id} run={run} test={t} open={i === 0}>
          {t.state !== "done" ? null : t.against ? (
            <Beside run={run} test={t} picked={picks[t.id]} mine={mine} />
          ) : (
            <>
              <Player run={run} test={t} />
              {mine && <Thumbs run={run} ask="This part:" about={{ test: t.id }} good={said(t.id)} onGood={(v) => setNow((n) => ({ ...n, [t.id]: v }))} />}
            </>
          )}
        </TestItem>
      ))}
    </div>
  );
}

function TestItem({ run, test: t, open, children }: { run: string; test: One; open: boolean; children: ReactNode }) {
  const [show, setShow] = useState(open);
  const a = t.from ?? t.asked?.from;
  const b = t.to ?? t.asked?.to;
  const name = a != null && b != null ? `${at(a)} to ${at(b)}` : "A test render";
  return (
    <details className="fold tritem" open={show} onToggle={(e) => setShow((e.target as HTMLDetailsElement).open)}>
      <summary>
        {name}{t.height ? `, ${t.height}p` : ""}{t.against ? ", two side by side" : ""}{t.state === "running" ? ": rendering" : t.state === "failed" ? ": not made" : ""}
      </summary>
      {t.settings && !t.against && <p className="muted">Made with {settingWords(t.settings)}.</p>}
      {t.state === "running" && (
        <>
          <div className={`bar small ${t.progress == null ? "indet" : ""}`}><i style={t.progress == null ? undefined : { width: `${Math.round(100 * t.progress)}%` }} /></div>
          {t.detail && <p className="muted" role="status">{t.detail}</p>}
        </>
      )}
      {t.state === "failed" && <p className="note bad">{t.problem || "This test render could not be made."}</p>}
      {t.state === "done" && show && children}
    </details>
  );
}

const MISSING: Record<string, string> = { director: "the AI director's plan", memes: "memes chosen by the AI", intro_memes: "the memes and sounds an AI chooses for the opening at that level" };

// The same script lines twice: the run's own cut, and one with other settings (so far always the usual ones).
function Beside({ run, test: t, picked, mine }: { run: string; test: One; picked?: Pick; mine: boolean }) {
  const other = t.against!;
  const box = useRef<HTMLDivElement>(null);
  const [pick, setPick] = useState<Pick | undefined>(picked);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (picked) setPick(picked);
  }, [picked]);
  const plain = Object.keys(inUse(other.settings)).length === 0 ? "Without them" : "The other settings";
  const differ = compared(t.settings || {}, other.settings);
  const missing = (other.missing || []).map((m) => MISSING[m]).filter(Boolean);

  // Both from the start. Two voices at once cannot be listened to, so the second is silent until its own sound is turned on.
  function both() {
    box.current?.querySelectorAll("video").forEach((v, i) => {
      v.currentTime = 0;
      v.muted = i > 0;
      v.play().catch(() => {});
    });
  }
  async function choose(p: Pick) {
    const before = pick;
    setSaving(true);
    setPick(p);
    setProblem(null);
    try {
      await api(`/api/runs/${run}/pick`, { method: "POST", body: JSON.stringify({ test: t.id, pick: p }) });
    } catch (e: any) {
      setPick(before);
      setProblem(e.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div ref={box}>
      <ul className="muted differ">
        {differ.map((d) => (
          <li key={d.name}>{d.name}: <strong>{d.a}</strong> instead of {d.b}</li>
        ))}
      </ul>
      {t.same && <p className="note">In this part the changes make no difference: both look and sound the same. Pick another part.</p>}
      {missing.length > 0 && <p className="muted">The second one is made without {missing.join(" and ")}: this run never had that, and a test render asks no AI.</p>}
      <div className="beside ab">
        <figure>
          <figcaption>With your changes{t.seconds ? `, ${at(t.seconds)} long` : ""}</figcaption>
          <Player run={run} test={t} />
        </figure>
        <figure>
          <figcaption>{plain}{other.seconds ? `, ${at(other.seconds)} long` : ""}</figcaption>
          <Player run={run} test={t} other />
        </figure>
      </div>
      <div className="acts">
        <button className="btn subtle" onClick={both}>Play both from the start</button>
      </div>
      {mine && (
        <div className="thumbs" role="group" aria-label="Which one is better?">
          <span className="ask">Which is better?</span>
          {([["this", "With my changes"], ["other", plain], ["same", "No difference"]] as [Pick, string][]).map(([p, name]) => (
            <button key={p} className={`btn soft ${pick === p ? "on" : ""}`} aria-pressed={pick === p} disabled={saving} onClick={() => choose(p)}>{name}</button>
          ))}
          {pick && <span className="hint" role="status">{saving ? "Saving…" : "Saved with this run."}</span>}
        </div>
      )}
      {problem && <p className="note bad">{problem}</p>}
    </div>
  );
}

// Thumbs up or down on one stretch. Pressing the chosen one again takes it back.
function Thumbs({ run, ask, about, good, onGood }: {
  run: string;
  ask: string;
  about: { test: string } | { from: number; to: number };
  good: boolean | null;
  onGood: (v: boolean | null) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function choose(v: boolean) {
    const before = good;
    const now = good === v ? null : v;
    onGood(now);
    setSaving(true);
    setProblem(null);
    try {
      await api(`/api/runs/${run}/thumb`, { method: "POST", body: JSON.stringify({ ...about, good: now }) });
    } catch (e: any) {
      onGood(before);
      setProblem(e.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="thumbs" role="group" aria-label={ask}>
      <span className="ask">{ask}</span>
      <button className={`btn soft ${good === true ? "on" : ""}`} aria-pressed={good === true} disabled={saving} onClick={() => choose(true)}>Good</button>
      <button className={`btn soft ${good === false ? "on" : ""}`} aria-pressed={good === false} disabled={saving} onClick={() => choose(false)}>Not good</button>
      {good !== null && <span className="hint" role="status">{saving ? "Saving…" : "Saved with this run."}</span>}
      {problem && <span className="note bad">{problem}</span>}
    </div>
  );
}
