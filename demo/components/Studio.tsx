"use client";
// Tito's page: start a video, and watch any run.
import { useCallback, useEffect, useState } from "react";
import { byLabel } from "@/lib/names";
import type { Changed } from "@/lib/settings";
import type { Me, RunSummary } from "@/lib/types";
import NewRun from "./NewRun";
import RunView from "./RunView";
import VideoStyle from "./VideoStyle";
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

export function RunList({ runs, open, onOpen, admin }: { runs: RunSummary[]; open: string | null; onOpen: (id: string) => void; admin?: boolean }) {
  if (!runs.length) return <p className="muted">No runs yet. Start one above and it will show up here.</p>;
  return (
    <ul className="runs">
      {runs.map((r) => (
        <li key={r.id}>
          <button className={`runrow ${open === r.id ? "on" : ""}`} onClick={() => onOpen(r.id)}>
            <span className={`led ${r.machine} ${r.machine === "up" && r.state ? r.state : ""}`} />
            <span className="rname">{nice(r.title || r.name)}</span>
            <span className="muted">{ago(r.createdAt)}</span>
            <span className="muted">{(r.machine === "up" && r.state && (r.ready ? "Ready" : STATE[r.state])) || WORD[r.machine]}</span>
            {admin && <span className="muted">{r.dollars != null ? `$${r.dollars.toFixed(2)}` : ""}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function Studio({ me }: { me: Me }) {
  const { runs, problem, refresh } = useRuns();
  const [open, setOpen] = useState<string | null>(null);
  const [changed, setChanged] = useState<Changed>({});

  // Open the newest run that is still on (or failing that the newest run), so a returning visitor lands on it.
  useEffect(() => {
    if (open || !runs?.length) return;
    const live = runs.find((r) => r.machine === "up" || r.machine === "starting") || runs[0];
    if (live) setOpen(live.id);
  }, [runs, open]);

  return (
    <>
      <div className="hello">
        <h1>Hi {me.name.split(" ")[0] || "there"}</h1>
        <p className="muted">Give Studio a Drive folder. It builds a draft you can watch and a Premiere package for your editor.</p>
      </div>
      {me.pretend && (
        <p className="note warn">Rehearsal mode is on: Start plays a short practice run to test this page. Nothing is built.</p>
      )}
      {me.controls && <VideoStyle changed={changed} onChange={setChanged} runs={runs} owner={me.role === "admin"} />}
      <NewRun
        pretend={me.pretend}
        changed={changed}
        onStarted={async (id) => {
          setChanged({}); // the next run starts from today's values again
          await refresh();
          setOpen(id);
        }}
      />
      {open && <RunView id={open} admin={me.role === "admin"} me={byLabel(me.name, me.role)} onChanged={refresh} />}
      <section className="card">
        <h2>Runs</h2>
        {problem && <p className="note bad">{problem}</p>}
        {runs == null && !problem ? <p className="muted">Loading…</p> : runs && <RunList runs={runs} open={open} onOpen={setOpen} />}
      </section>
    </>
  );
}
