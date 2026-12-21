"use client";
// The owner's control panel: everything Studio has, plus the controls and the money.
import { useEffect, useState } from "react";
import { waitsFor, type Changed } from "@/lib/settings";
import type { Me } from "@/lib/types";
import NewRun, { type OwnerOptions } from "./NewRun";
import RunView from "./RunView";
import { RunList, useRuns } from "./Studio";
import VideoStyle from "./VideoStyle";
import { api, clock } from "./util";

type Account = {
  hoursLeft: number | null;
  hoursIncluded: number | null;
  periodEnd: string | null;
  running: number | null;
  walletDollars: number | null;
  planDollars: number | null;
  settings: { snapshot: string | null; machineType: string; aiKey: boolean; giphyKey?: boolean; pretend: boolean };
};

const STEP_IDS = "download, script, match, listen, camera, rounds, assemble, clips, direct, build, render, premiere, check";

export default function Admin({ me }: { me: Me }) {
  const { runs, problem, refresh } = useRuns();
  const [open, setOpen] = useState<string | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [accountProblem, setAccountProblem] = useState<string | null>(null);
  const [opt, setOpt] = useState<OwnerOptions>({ premiere: true, machineType: "large", directorModel: null, onlySteps: null });
  const [changed, setChanged] = useState<Changed>({});
  const [only, setOnly] = useState("");
  const [redo, setRedo] = useState("");
  const [mapNote, setMapNote] = useState<string | null>(null);

  useEffect(() => {
    api<{ account: Account }>("/api/account")
      .then((r) => {
        setAccount(r.account);
        setOpt((o) => ({ ...o, machineType: r.account.settings.machineType }));
      })
      .catch((e) => setAccountProblem(e.message));
  }, []);

  async function uploadMap(file: File) {
    setMapNote("sending");
    try {
      const res = await fetch("/admin/map", { method: "POST", headers: { "Content-Type": "text/html; charset=utf-8" }, body: await file.text() });
      const j = await res.json().catch(() => ({}));
      setMapNote(res.ok ? "The new system map is in place." : j.error || "The upload did not work. Try again.");
    } catch {
      setMapNote("The upload did not work. Try again.");
    }
  }

  const on = (runs || []).filter((r) => r.machine === "up" || r.machine === "starting").length;
  const spent = (runs || []).reduce((a, r) => a + (r.dollars || 0), 0);
  const s = account?.settings;

  return (
    <>
      <div className="hello">
        <h1>Control panel</h1>
        <p className="muted">Start and watch runs with owner options, and keep an eye on the machines and the money.</p>
      </div>

      <section className="card">
        <h2>Machines and money</h2>
        {accountProblem && <p className="note bad">{accountProblem}</p>}
        <div className="stats">
          <div><b>{on}</b><span>Studio machines on now</span></div>
          <div><b>{account?.running ?? "–"}</b><span>machines on in the whole Boat account</span></div>
          <div><b>{account?.hoursLeft != null ? Math.round(account.hoursLeft) : "–"} h</b><span>machine time left{account?.periodEnd ? ` until ${clock(account.periodEnd)}` : ""}</span></div>
          <div><b>${spent.toFixed(2)}</b><span>Studio machine time this month</span></div>
        </div>
        {s && (
          <ul className="settings">
            <li className={s.pretend ? "warn" : "ok"}>
              {s.pretend ? "Rehearsal mode is ON: Start plays a practice run and builds nothing." : "Real runs: Start builds the video on Boat."}
            </li>
            <li className={s.aiKey ? "ok" : "warn"}>
              {s.aiKey ? "AI key is set: runs use the AI director." : "No AI key is set, so runs cannot use the AI director yet."}
            </li>
            <li className={s.giphyKey ? "ok" : "warn"}>
              {s.giphyKey ? "GIPHY key is set: runs can add memes." : "No GIPHY key is set, so runs skip the meme step."}
            </li>
            <li className={s.snapshot ? "ok" : "warn"}>
              {s.snapshot ? `New runs start from the saved machine image "${s.snapshot}".` : "No saved machine image is set: runs start from a bare machine."}
            </li>
          </ul>
        )}
      </section>

      <VideoStyle
        changed={changed}
        onChange={setChanged}
        runs={runs}
        owner
        locked={opt.directorModel ? { "director.model": "The model named under Advanced is used instead." } : undefined}
      >
      <details className="fold advanced">
        <summary>
          Advanced
          <span className="muted">
            {opt.premiere !== false ? "Premiere on" : "Premiere off"} · {opt.machineType} machine
            {opt.handOut === false ? " · one machine" : ""}
            {opt.stopAtReady ? " · stop at Ready" : ""}
            {opt.startAnyway ? " · start anyway" : ""}
          </span>
        </summary>
        <p className="muted">These apply to runs you start from this page, and only you see them. Using the AI is control 9 above, and the size of the draft is control 10.</p>
        <div className="grid">
          <label className="check">
            <input type="checkbox" checked={opt.premiere !== false} onChange={(e) => setOpt({ ...opt, premiere: e.target.checked })} /> Make the Premiere package
          </label>
          <label className="check">
            <input type="checkbox" checked={opt.handOut !== false} onChange={(e) => setOpt({ ...opt, handOut: e.target.checked })} /> Use several machines when that is faster
          </label>
          <label className="check">
            <input type="checkbox" checked={opt.stopAtReady === true} onChange={(e) => setOpt({ ...opt, stopAtReady: e.target.checked })} /> Stop at Ready so I can tune (the cut is built, nothing is rendered until Make is pressed)
          </label>
          <label className="check">
            <input type="checkbox" checked={opt.startAnyway === true} onChange={(e) => setOpt({ ...opt, startAnyway: e.target.checked })} /> Start even if the folder check finds problems or the links are missing
          </label>
          <label>
            Video id (empty to name it after the folder)
            <input value={opt.videoId || ""} onChange={(e) => setOpt({ ...opt, videoId: e.target.value.trim() || null })} placeholder="for example: prx-miks-demo" />
          </label>
          <label>
            Another AI director model, by name (empty to use control 9)
            <input value={opt.directorModel || ""} disabled={Boolean(waitsFor("director.model", changed))}
              onChange={(e) => {
                setOpt({ ...opt, directorModel: e.target.value.trim() || null });
                const { "director.model": _, ...rest } = changed; // a name typed here takes the control's place
                setChanged(rest);
              }}
              placeholder="claude-fable-5-2" />
          </label>
          <label>
            Machine size
            <select value={opt.machineType} onChange={(e) => setOpt({ ...opt, machineType: e.target.value })}>
              <option value="small">Small (2 cores, $0.018/h)</option>
              <option value="default">Medium (4 cores, $0.036/h)</option>
              <option value="large">Large (8 cores, $0.072/h)</option>
            </select>
          </label>
          <label>
            Redo these steps even if finished (empty for none)
            <input
              value={redo}
              onChange={(e) => {
                setRedo(e.target.value);
                const ids = e.target.value.split(",").map((x) => x.trim()).filter(Boolean);
                setOpt({ ...opt, redoSteps: ids.length ? ids : null });
              }}
              placeholder="for example: render, premiere"
            />
          </label>
          <label>
            Only these steps (empty for all)
            <input
              value={only}
              onChange={(e) => {
                setOnly(e.target.value);
                const ids = e.target.value.split(",").map((x) => x.trim()).filter(Boolean);
                setOpt({ ...opt, onlySteps: ids.length ? ids : null });
              }}
              placeholder="for example: build, render"
            />
          </label>
        </div>
        <p className="muted small">Step names: {STEP_IDS}.</p>
      </details>
      </VideoStyle>

      <NewRun
        pretend={me.pretend}
        ownerOptions={opt}
        changed={changed}
        onStarted={async (id) => {
          setChanged({}); // the next run starts from today's values again
          await refresh();
          setOpen(id);
        }}
      />
      {open && (
        <RunView
          id={open}
          admin
          onChanged={async () => {
            const r = await refresh();
            if (r && !r.some((x) => x.id === open)) setOpen(null);
          }}
        />
      )}

      <section className="card">
        <h2>All runs</h2>
        {problem && <p className="note bad">{problem}</p>}
        {runs == null && !problem ? <p className="muted">Loading…</p> : runs && <RunList runs={runs} open={open} onOpen={setOpen} admin />}
        <p className="muted small">
          A machine that is on costs money by the second and goes to sleep by itself (8 hours after starting, a day after finishing). Asleep
          costs nothing and keeps its files 14 days.
        </p>
      </section>
      <section className="card">
        <h2>What people said about the videos</h2>
        <p className="muted">One record per video: which of two test renders was picked, thumbs up or down, and the settings people ended on. It is only kept; nothing learns from it yet.</p>
        <a className="btn" href="/api/signals" target="_blank" rel="noreferrer">Open the records</a>
      </section>
      <section className="card">
        <h2>System map</h2>
        <p className="muted">How every part of the pipeline fits together. Kept in a private store and only shown to owners.</p>
        <div className="row wrap">
          <a className="btn" href="/admin/map" target="_blank" rel="noreferrer">Open the system map</a>
        <label className="btn subtle filebtn">
          {mapNote === "sending" ? "Uploading…" : "Upload a new copy"}
          <input type="file" accept=".html,text/html" hidden disabled={mapNote === "sending"} onChange={(e) => e.target.files?.[0] && uploadMap(e.target.files[0])} />
        </label>
        </div>
        {mapNote && mapNote !== "sending" && <p className="note">{mapNote}</p>}
      </section>
    </>
  );
}
