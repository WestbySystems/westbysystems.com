"use client";
// Render one to five minutes of the planned video and watch it here, before (or after) the whole draft is made.
// The part is picked on the bar above or with the slider; the machine moves each end to the nearest cut.
import { useEffect, useState } from "react";
import { inUse, say, CONTROLS } from "@/lib/settings";
import { TEST_LONGEST, TEST_SHORTEST } from "@/lib/tests";
import type { TestRender as One } from "@/lib/types";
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
export function Player({ run, test }: { run: string; test: One }) {
  const [url, setUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setProblem(null);
    api<{ url: string }>(`/api/runs/${run}/test?t=${encodeURIComponent(test.id)}`)
      .then((r) => live && setUrl(r.url))
      .catch((e: Error) => live && setProblem(e.message));
    return () => {
      live = false;
    };
  }, [run, test.id, tries]);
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

export default function TestRender({ run, seconds, tests, window: w, onWindow, busy, mine, onStarted }: {
  run: string;
  seconds: number; // the length of the cut
  tests: One[];
  window: Window;
  onWindow: (w: Window) => void;
  busy: boolean; // the machine is working, or the bar is behind the controls
  mine: boolean;
  onStarted: () => Promise<unknown>;
}) {
  const [height, setHeight] = useState(720);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const lengths = [60, 120, 180, 240, TEST_LONGEST].filter((s) => s < seconds);
  if (seconds <= TEST_LONGEST) lengths.push(Math.max(1, Math.floor(seconds)));
  const running = tests.find((t) => t.state === "running");

  async function start() {
    setSending(true);
    setProblem(null);
    try {
      await api(`/api/runs/${run}/test`, { method: "POST", body: JSON.stringify({ from: w.from, to: w.from + w.long, height }) });
      await onStarted();
    } catch (e: any) {
      setProblem(e.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="testrender">
      <h3>Watch a part of it first</h3>
      {mine ? (
        <>
          <p className="muted">
            Pick a part on the bar or with the slider. Only that part is rendered, as a file of its own: the draft and the Premiere
            package stay as they are, and no AI is asked.
          </p>
          <div className="row wrap">
            <label>
              Starts at {at(w.from)}
              <input type="range" min={0} max={Math.max(0, Math.floor(seconds - w.long))} step={1} value={Math.round(w.from)}
                onChange={(e) => onWindow(inside({ ...w, from: Number(e.target.value) }, seconds))} />
            </label>
            <label>
              Length
              <select value={w.long} onChange={(e) => onWindow(inside({ ...w, long: Number(e.target.value) }, seconds))}>
                {lengths.map((s) => (
                  <option key={s} value={s}>{s % 60 === 0 && s >= TEST_SHORTEST ? `${s / 60} minute${s > 60 ? "s" : ""}` : `All of it (${at(s)})`}</option>
                ))}
              </select>
            </label>
            <label>
              Picture
              <select value={height} onChange={(e) => setHeight(Number(e.target.value))}>
                <option value={360}>360p, quickest</option>
                <option value={720}>720p</option>
                <option value={1080}>1080p, sharpest</option>
              </select>
            </label>
            <button className="btn" disabled={busy || sending || Boolean(running)} onClick={start}>
              {sending ? "Starting…" : running ? "Rendering…" : `Render ${at(w.from)} to ${at(w.from + w.long)}`}
            </button>
          </div>
        </>
      ) : (
        tests.length === 0 && <p className="muted">The person who started this run, or the owner, can render a part of it.</p>
      )}
      {problem && <p className="note bad">{problem}</p>}
      {tests.map((t, i) => (
        <TestItem key={t.id} run={run} test={t} open={i === 0} />
      ))}
    </div>
  );
}

function TestItem({ run, test: t, open }: { run: string; test: One; open: boolean }) {
  const [show, setShow] = useState(open);
  const a = t.from ?? t.asked?.from;
  const b = t.to ?? t.asked?.to;
  const name = a != null && b != null ? `${at(a)} to ${at(b)}` : "A test render";
  return (
    <details className="fold" open={show} onToggle={(e) => setShow((e.target as HTMLDetailsElement).open)}>
      <summary>
        {name}{t.height ? `, ${t.height}p` : ""}{t.state === "running" ? ": rendering" : t.state === "failed" ? ": not made" : ""}
      </summary>
      {t.settings && <p className="muted">Made with {settingWords(t.settings)}.</p>}
      {t.state === "running" && (
        <>
          <div className={`bar small ${t.progress == null ? "indet" : ""}`}><i style={t.progress == null ? undefined : { width: `${Math.round(100 * t.progress)}%` }} /></div>
          {t.detail && <p className="muted" role="status">{t.detail}</p>}
        </>
      )}
      {t.state === "failed" && <p className="note bad">{t.problem || "This test render could not be made."}</p>}
      {t.state === "done" && show && <Player run={run} test={t} />}
    </details>
  );
}
