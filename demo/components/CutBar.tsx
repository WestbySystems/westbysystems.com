"use client";
// The planned video as one bar: a block per section of the script, striped by what is on screen, with the numbers
// beside it. While a run is at Ready the ten controls sit under it: moving one builds the cut again on the run's
// machine (no render, no AI) and the bar follows.
// Every number is printed as the machine sent it (screen_time.py's own); nothing is counted here.
import { useEffect, useMemo, useRef, useState } from "react";
import type { CutView } from "@/lib/types";
import { inUse, type Changed } from "@/lib/settings";
import type { Pick, TestRender as Test } from "@/lib/types";
import TestRender, { inside, type Window } from "./TestRender";
import VideoStyle from "./VideoStyle";

const at = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
const css = (kind: string) => `k-${kind.replace(/[^a-z]+/gi, "-").toLowerCase()}`;
const same = (a: Changed, b: Changed) => {
  const line = (c: Changed) => JSON.stringify(Object.entries(c).sort(([x], [y]) => (x < y ? -1 : 1)));
  return line(a) === line(b);
};
const WAIT = 1200; // a slider is let go before anything is sent

// "picked" is the part a test render would show; a click on the bar puts its start there.
export function Bar({ cut, picked, onPick }: { cut: CutView; picked?: Window; onPick?: (at: number) => void }) {
  const total = cut.seconds || 1;
  const stripes = useMemo(() => {
    let t = 0;
    return cut.stripes.map(([k, tenths]) => {
      const s = { kind: cut.kinds[k], from: t, long: tenths / 10 };
      t += s.long;
      return s;
    });
  }, [cut]);
  const numbers: [string, string][] = [
    ["Length", at(cut.seconds)],
    ["Minimap on screen", pct(cut.minimap_share)],
    ["Longest minimap stretch", cut.longest_minimap ? `${cut.longest_minimap.seconds} s, at ${at(cut.longest_minimap.at)}` : "none"],
    ["Tito on camera", pct(cut.presenter_share)],
    ["Cuts per minute", cut.cuts_per_minute == null ? "not counted" : String(cut.cuts_per_minute)],
  ];
  return (
    <>
      <div className="cutbar" role="img" aria-label={`The planned video, ${at(cut.seconds)} long, in ${cut.sections.length} sections`}>
        <div
          className={`stripes ${onPick ? "pick" : ""}`}
          onClick={onPick && ((e) => {
            const box = e.currentTarget.getBoundingClientRect();
            onPick((total * (e.clientX - box.left)) / (box.width || 1));
          })}
        >
          {picked && <b style={{ left: `${(100 * picked.from) / total}%`, width: `${(100 * picked.long) / total}%` }} />}
          {stripes.map((s) => (
            <i key={s.from} className={css(s.kind)} style={{ flexGrow: s.long }} title={`${at(s.from)}  ${s.kind}, ${s.long.toFixed(1)} s`} />
          ))}
        </div>
        <div className="blocks">
          {cut.sections.map((s) => (
            <span key={s.at} style={{ width: `${(100 * s.seconds) / total}%` }} title={`${at(s.at)}  ${s.name || "The whole video"}, ${at(s.seconds)} long`}>
              {s.name.replace(/^Round\s+/i, "").replace(/\s*\(.*$/, "") || "All"}
            </span>
          ))}
        </div>
      </div>
      <dl className="cutnumbers">
        {numbers.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <ul className="cutkinds">
        {Object.entries(cut.share)
          .sort(([, a], [, b]) => b - a)
          .map(([k, v]) => (
            <li key={k}>
              <i className={css(k)} /> {k} {pct(v)}
            </li>
          ))}
      </ul>
    </>
  );
}

// The controls that cannot follow without paying an AI, and why. Nothing here ever asks an AI.
function locks(cut: CutView): Record<string, string> {
  const out: Record<string, string> = {
    "director.model": "Another AI model means paying the AI again, so choose it when you start a new run.",
    "notes.ai_reader": "Reading notes with an AI is paid, so switch it on when you start a new run.",
  };
  if (!cut.ai_saved.director) out["director.on"] = "The AI director did not run for this cut. Start a new run to use it.";
  if (!cut.ai_saved.memes) out["memes.on"] = "No AI chose memes for this cut. Start a new run to have it choose.";
  const chosen = cut.ai_saved.intro_memes || [];
  if (!chosen.length) out["intro.memes"] = "No AI chose memes and sounds for this opening. Start a new run to have it choose.";
  return out;
}

export default function CutBar({ run, cut, tests, picks, thumbs, finishedAt, ready, mine, working, onBuild, onTest }: {
  run: string;
  cut: CutView;
  tests: Test[]; // the parts rendered alone so far
  picks?: Record<string, Pick>; // which of two was picked, by test render
  thumbs?: Record<string, boolean>; // thumbs up or down, by stretch
  finishedAt?: string | null; // when the draft was finished; null while there is none to judge
  ready: boolean; // the run stands at Ready
  mine: boolean;
  working: boolean; // the machine is busy
  onBuild: (settings: Changed) => Promise<void>; // builds the cut again and stays at Ready
  onTest: () => Promise<unknown>; // a test render was asked for: look at the run again
}) {
  const [changed, setChanged] = useState<Changed | null>(null); // null: as the cut on the machine has them
  const [tuning, setTuning] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [part, setPart] = useState<Window>({ from: 0, long: 60 });
  const sent = useRef<string | null>(null);
  const want = inUse(changed ?? cut.settings);
  const picked = inside(part, cut.seconds); // the video may have become shorter since
  const canTest = Boolean(cut.test_render);
  const behind = changed !== null && !same(want, inUse(cut.settings));
  const key = JSON.stringify(Object.entries(want).sort());

  useEffect(() => {
    if (ready) setTuning(true); // stays open while the machine builds the cut again
  }, [ready]);
  useEffect(() => {
    if (!behind || !ready || working || sent.current === key) return;
    const timer = setTimeout(() => {
      sent.current = key; // one press of a control is sent once: a refused value must not be sent for ever
      setProblem(null);
      onBuild(want).catch((e: Error) => setProblem(e.message));
    }, WAIT);
    return () => clearTimeout(timer);
  }, [behind, ready, working, key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Laid out like the mock-up: the bar and a part to try first, then the video style, then (in RunView) Make the draft.
  const heading = ready && mine && canTest ? "Try a part first" : ready || tuning ? "The planned video" : "What is on screen";
  return (
    <div className={`cut ${behind ? "behind" : ""}`}>
      <section className="group">
        <h3>{heading}</h3>
        <div className="cutcard">
          <Bar cut={cut} {...(canTest && mine ? { picked, onPick: (s: number) => setPart(inside({ ...picked, from: s }, cut.seconds)) } : {})} />
          {behind && !problem && <p className="hint" role="status">Building the cut again with your change. The bar still shows the cut before it.</p>}
          {problem && <p className="note bad">{problem}</p>}
          {(canTest || tests.length > 0) && (
            <TestRender run={run} cut={cut} tests={tests} picks={picks || {}} thumbs={thumbs || {}} finishedAt={finishedAt} window={picked} onWindow={setPart} busy={working || (behind && ready)}
              mine={mine && canTest} onStarted={onTest} />
          )}
        </div>
      </section>
      {tuning && mine && (
        <VideoStyle
          changed={changed ?? cut.settings}
          onChange={(c) => {
            sent.current = null;
            setChanged(c);
          }}
          runs={null}
          locked={locks(cut)}
          intro="For this run. Move a control and the cut is built again in about a minute: nothing is rendered and no AI is asked. What the script asks for always wins."
        />
      )}
    </div>
  );
}
