"use client";
// Tito's page: one view at a time. Home (the run that is on, then every video), New video, or one run.
import { useCallback, useEffect, useState } from "react";
import { byLabel } from "@/lib/names";
import type { Changed } from "@/lib/settings";
import type { Me, RunSummary } from "@/lib/types";
import ComparePicker from "./ComparePicker";
import NewRun from "./NewRun";
import RunView from "./RunView";
import { ago, api, nice } from "./util";

export function useRuns() {
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      const r = await api<{ runs: RunSummary[] }>("/api/runs");
      setRuns(r.runs);
      setProblem(null);
      return r.runs;
    } catch (e: any) {
      setProblem(e.message);
      return null;
    }
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 20000);
    return () => clearInterval(t);
  }, [refresh]);
  return { runs, problem, refresh };
}

const STATE: Record<string, string> = { done: "Finished", failed: "Stopped on a problem", waiting: "Waiting", running: "Running" };
const WORD: Record<RunSummary["machine"], string> = {
  starting: "Starting",
  up: "Getting ready",
  stopping: "Going to sleep",
  asleep: "Asleep",
  gone: "Gone",
};
// The one word a run's row shows: what the run reports while its machine is on, else what the machine is doing.
function word(r: RunSummary): string {
  return (r.machine === "up" && r.state && (r.ready ? "Ready" : STATE[r.state])) || WORD[r.machine];
}

export function RunList({ runs, open, onOpen, admin }: { runs: RunSummary[]; open: string | null; onOpen: (id: string) => void; admin?: boolean }) {
  if (!runs.length) return <p className="muted">No videos yet.</p>;
  return (
    <ul className="runs">
      {runs.map((r) => (
        <li key={r.id}>
          <button className={`runrow ${open === r.id ? "on" : ""}`} onClick={() => onOpen(r.id)}>
            <span className={`led ${r.machine} ${r.machine === "up" && r.state ? r.state : ""}`} />
            <span className="rname">{nice(r.title || r.name)}</span>
            <span className="muted">{ago(r.createdAt)}</span>
            <span className="muted">{word(r)}</span>
            {admin && <span className="muted">{r.dollars != null ? `$${r.dollars.toFixed(2)}` : ""}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

// The run that is on right now, at the top of home. The list of runs carries no step or percentage,
// so the bar only says "working" (it moves) or how it ended; the run's own page has the detail.
function NowCard({ r, onOpen }: { r: RunSummary; onOpen: () => void }) {
  const working = r.machine === "starting" || (r.machine === "up" && !r.ready && (r.state == null || r.state === "starting" || r.state === "running"));
  const tone = r.state === "done" ? "good" : r.state === "failed" ? "bad" : working ? "indet" : "";
  const line = working
    ? "You can close this page; it keeps going."
    : r.ready
      ? "The cut is ready. Open it to tune it and make the draft."
      : r.state === "done"
        ? "Open it to watch the draft and get the Premiere package."
        : r.state === "failed"
          ? "Open it to see what went wrong and carry on."
          : "Open it to see what it needs.";
  return (
    <button type="button" className="nowcard" onClick={onOpen}>
      <span className="nc-k">Now · started {ago(r.createdAt)}</span>
      <span className="nc-t">{nice(r.title || r.name)}</span>
      <span className="nc-h">{word(r)}</span>
      <span className={`bar ${tone}`} aria-hidden="true">
        <i style={tone === "indet" ? undefined : { width: r.state === "done" || r.state === "failed" || r.ready ? "100%" : "0%" }} />
      </span>
      <span className="nc-s">{line}</span>
    </button>
  );
}

type View = { kind: "home" } | { kind: "new" } | { kind: "run"; id: string };

function Back({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="navback" onClick={onClick}>
      <svg viewBox="0 0 8 14" aria-hidden="true">
        <path d="M7 1L1 7l6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Videos
    </button>
  );
}

export default function Studio({ me }: { me: Me }) {
  const { runs, problem, refresh } = useRuns();
  const [view, setView] = useState<View>({ kind: "home" });
  const [changed, setChanged] = useState<Changed>({});
  const go = (v: View) => {
    setView(v);
    window.scrollTo(0, 0);
  };
  const home = () => go({ kind: "home" });
  const rehearsal = me.pretend && (
    <p className="note warn">Rehearsal mode is on: Start plays a short practice run to test this page. Nothing is built.</p>
  );

  if (view.kind === "new")
    return (
      <>
        <Back onClick={home} />
        <h1 className="studio-h">New video</h1>
        {rehearsal}
        <NewRun
          full
          pretend={me.pretend}
          changed={changed}
          onChange={me.controls ? setChanged : undefined}
          runs={runs}
          owner={me.role === "admin"}
          onStarted={async (id) => {
            setChanged({}); // the next run starts from today's values again
            await refresh();
            go({ kind: "run", id });
          }}
        />
      </>
    );

  if (view.kind === "run") {
    const id = view.id;
    return (
      <>
        <Back onClick={home} />
        <RunView
          id={id}
          admin={me.role === "admin"}
          me={byLabel(me.name, me.role)}
          onChanged={async () => {
            // a deleted run has nothing left to show: back to the list
            const r = await refresh();
            if (r && !r.some((x) => x.id === id)) home();
          }}
        />
      </>
    );
  }

  // The newest run whose machine is on (runs come newest first).
  const live = runs?.find((r) => r.machine === "up" || r.machine === "starting");
  return (
    <>
      {live && <NowCard r={live} onOpen={() => go({ kind: "run", id: live.id })} />}
      <div className="lead">
        <div>
          <p className="hi">Hi {me.name.split(" ")[0] || "there"}</p>
          <h1>Videos</h1>
        </div>
        <button type="button" className="btn primary big" onClick={() => go({ kind: "new" })}>
          New video
        </button>
      </div>
      {rehearsal}
      {problem && <p className="note bad">{problem}</p>}
      {runs == null && !problem ? <p className="muted">Loading…</p> : runs && <RunList runs={runs} open={null} onOpen={(id) => go({ kind: "run", id })} />}
      {runs && runs.length > 1 && <ComparePicker runs={runs} admin={me.role === "admin"} me={byLabel(me.name, me.role)} />}
    </>
  );
}
