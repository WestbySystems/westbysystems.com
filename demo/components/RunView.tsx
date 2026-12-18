"use client";
// One run, live: what is happening now, what is done, what is still to come, and the results.
import { useCallback, useEffect, useRef, useState } from "react";
import type { RunDetail, Step } from "@/lib/types";
import MatchNeeded from "./MatchNeeded";
import { ago, api, between, clock, size, span, nice, tidy } from "./util";

const MARK: Record<Step["state"], string> = { todo: "", running: "", done: "✓", skipped: "–", waiting: "!", failed: "✕" };

export default function RunView({ id, admin, me, onChanged }: { id: string; admin: boolean; me?: string; onChanged: () => void }) {
  const [run, setRun] = useState<RunDetail | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string | null>(null);
  const [draftSrc, setDraftSrc] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ run: RunDetail }>(`/api/runs/${id}`);
      setRun(r.run);
      setProblem(null);
      // Keep the first working player link: swapping it would restart the video.
      setDraftSrc((old) => old || r.run.links?.draft || null);
      return r.run;
    } catch (e: any) {
      setProblem(e.message);
      return null;
    }
  }, [id]);

  useEffect(() => {
    let live = true;
    setRun(null);
    setDraftSrc(null);
    setLog(null);
    const tick = async () => {
      const r = await load();
      if (!live) return;
      const s = r?.status?.state;
      const settled = r && (r.machine === "asleep" || r.machine === "gone" || s === "done" || s === "failed");
      timer.current = setTimeout(tick, settled ? 60000 : 4000);
    };
    tick();
    return () => {
      live = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [id, load]);

  async function carryOn(retryMatch: boolean) {
    setBusy("retry");
    try {
      await api(`/api/runs/${id}/retry`, { method: "POST", body: JSON.stringify({ retryMatch }) });
      await load();
    } catch (e: any) {
      setProblem(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function act(what: "stop" | "wake" | "delete") {
    if (what === "stop" && !confirm("Stop this run? What it has made so far is kept for 14 days.")) return;
    if (what === "delete" && !confirm("Delete this run and everything it made? This cannot be undone.")) return;
    setBusy(what);
    try {
      if (what === "delete") await api(`/api/runs/${id}`, { method: "DELETE" });
      else await api(`/api/runs/${id}/${what}`, { method: "POST" });
      await load();
      onChanged();
    } catch (e: any) {
      setProblem(e.message);
    } finally {
      setBusy(null);
    }
  }

  // Download links last an hour, so get a fresh one at the moment of the click.
  async function download(which: "draft" | "premiere") {
    setBusy(which);
    const r = await load();
    setBusy(null);
    const url = r?.links?.[which];
    if (url) window.location.href = url;
    else setProblem("That file is not reachable right now. If the machine is asleep, wake it first.");
  }

  if (!run) return <section className="card">{problem ? <p className="note bad">{problem}</p> : <p className="muted">Loading the run…</p>}</section>;

  const st = run.status;
  const steps = st?.steps || [];
  const done = steps.filter((s) => s.state === "done" || s.state === "skipped").length;
  const pct = Math.round(100 * Math.min(1, Math.max(0, st?.progress ?? (steps.length ? done / steps.length : 0))));
  const state = st?.state;
  const finished = state === "done";
  const out = st?.outputs;

  const mine = admin || (me != null && run.by === me);
  const stepList = (
          <ol className="steps">
            {steps.map((s) => (
              <li key={s.id} className={s.state}>
                <span className="mark">{s.state === "running" ? <span className="spin" /> : MARK[s.state]}</span>
                <div className="body">
                  <div className="line">
                    <strong>{s.title}</strong>
                    <span className="when">
                      {s.state === "done" && s.started_at && s.ended_at && between(s.started_at, s.ended_at)}
                      {s.state === "running" && s.started_at && `${between(s.started_at)} so far`}
                      {s.state === "todo" && "to come"}
                      {s.state === "skipped" && "skipped"}
                      {s.state === "waiting" && "waiting"}
                      {s.state === "failed" && "problem"}
                    </span>
                  </div>
                  {s.what && <p className="what">{s.what}</p>}
                  {s.state === "running" && s.progress != null && (
                    <div className="bar small"><i style={{ width: `${Math.round(100 * s.progress)}%` }} /></div>
                  )}
                  {s.detail && s.state !== "todo" && <p className="detail">{s.detail}</p>}
                  {s.problem && <p className="note bad">{s.problem}</p>}
                </div>
              </li>
            ))}
          </ol>
  );

  return (
    <section className="card run">
      <div className="runhead">
        <div>
          <h2>{nice(st?.video?.name || run.name)}</h2>
          <p className="muted">
            Started {clock(st?.started_at || run.createdAt)} ({ago(st?.started_at || run.createdAt)})
            {run.by && run.by.length <= 14 ? ` by ${run.by.charAt(0).toUpperCase()}${run.by.slice(1)}` : ""}
          </p>
        </div>
        <span className={`pill ${finished ? "good" : state === "failed" ? "bad" : state === "waiting" ? "warn" : ""}`}>
          {run.machine === "asleep"
            ? "Asleep"
            : run.machine === "stopping"
              ? "Going to sleep"
            : run.machine === "gone"
              ? "Gone"
              : finished
                ? "Finished"
                : state === "failed"
                  ? "Stopped on a problem"
                  : state === "waiting"
                    ? "Waiting"
                    : "Running"}
        </span>
      </div>
      {problem && <p className="note bad">{problem}</p>}

      {run.machine === "asleep" && (
        <div className="callout">
          <p>
            <strong>This run&apos;s machine is asleep.</strong> Everything it made is kept for 14 days from when it went to sleep. Wake it to
            watch the draft or download the Premiere package; it goes back to sleep by itself after six hours.
          </p>
          {mine ? (
            <button className="btn primary" disabled={busy !== null} onClick={() => act("wake")}>
              {busy === "wake" ? "Waking…" : "Wake it"}
            </button>
          ) : (
            <p className="muted">The person who started this run, or the owner, can wake it.</p>
          )}
        </div>
      )}
      {run.machine === "stopping" && (
        <div className="callout">
          <p>
            <strong>This run&apos;s machine is going to sleep.</strong> That takes a minute or two. Everything it made is kept for 14 days,
            and you can wake it again from this page.
          </p>
        </div>
      )}
      {run.machine === "gone" && <p className="note bad">This run&apos;s machine no longer exists, so its files are gone.</p>}
      {run.machine === "starting" && (
        <div className="now">
          <div className="bar indet"><i /></div>
          <p className="headline">Starting the build machine</p>
          <p className="muted">This takes under a minute. Then it copies your Drive folder and gets to work.</p>
        </div>
      )}
      {run.machine === "up" && !st && (
        <div className="now">
          <div className="bar indet"><i /></div>
          <p className="headline">{run.setupStatus === "failed" ? "The run could not start" : "The machine is on and getting ready"}</p>
          <p className="muted">
            {run.setupStatus === "failed"
              ? "The owner can see the reason in the control panel."
              : run.statusProblem || "The first progress report arrives in a few seconds."}
          </p>
          {admin && run.setupError && <pre className="log">{run.setupError}</pre>}
        </div>
      )}

      {st && run.machine === "up" && (
        <>
          <div className="now">
            <div className={`bar ${state === "failed" ? "bad" : finished ? "good" : ""}`}>
              <i style={{ width: `${finished ? 100 : pct}%` }} />
            </div>
            <div className="nowrow">
              <p className="headline">{finished && !out?.draft && !out?.premiere_zip ? "Finished. The chosen steps are done." : st.headline || (finished ? "Finished" : "Working")}</p>
              <p className={`pct ${finished ? "good" : ""}`}>{finished ? "100%" : `${pct}%`}</p>
            </div>
            <p className="muted">
              {steps.length > 0 && `${done} of ${steps.length} steps done`}
              {!finished && state !== "failed" && st.eta_seconds != null && st.eta_seconds > 0 && ` · about ${span(st.eta_seconds)} left`}
              {finished && st.finished_at && ` · took ${between(st.started_at, st.finished_at)}`}
              {!finished && st.updated_at && ` · last report ${ago(st.updated_at)}`}
            </p>
          </div>

          {(finished || out?.draft) && (
            <div className="results">
              <h3>Your draft</h3>
              {!finished && <p className="muted">The draft is ready to watch now. The run is still finishing the last steps.</p>}
              {draftSrc ? (
                <video controls preload="metadata" src={draftSrc} onError={() => setDraftSrc(null)} />
              ) : (
                <p className="muted">{out?.draft ? "Loading the draft…" : "This run made no draft video."}</p>
              )}
              <div className="row wrap">
                {out?.draft && (
                  <button className="btn" disabled={busy !== null} onClick={() => download("draft")}>
                    Download the draft{out.draft_seconds ? ` (${span(out.draft_seconds)})` : ""}
                  </button>
                )}
                {out?.premiere_zip && (
                  <button className="btn primary" disabled={busy !== null} onClick={() => download("premiere")}>
                    Download the Premiere package{out.premiere_bytes ? ` (${size(out.premiere_bytes)})` : ""}
                  </button>
                )}
              </div>
              {out?.premiere_zip && (
                <p className="muted">
                  The Premiere package is for your editor: unzip it, then in Premiere choose File &gt; Import and pick the .xml file inside.
                  It is a big download. If it stops part-way, press the button again.
                </p>
              )}
              {finished && run.stopsAt && (
                <p className="muted">
                  These files stay ready until {clock(run.stopsAt)}. After that, press &quot;Wake it&quot; here to get them back (kept 14 days).
                </p>
              )}
            </div>
          )}

          {state === "waiting" && admin && <MatchNeeded id={id} busy={busy !== null} onRetry={() => carryOn(true)} />}
          {state === "waiting" && !admin && (
            <div className="callout">
              <p>
                <strong>The run is waiting for the match recording.</strong> YouTube would not hand the match to the build machine this
                time, so Studio is fetching it another way. That usually sorts itself out within half an hour, and everything that
                does not need the match has carried on meanwhile. Nothing made so far is lost.
              </p>
            </div>
          )}
          {state === "failed" && admin && (
            <div className="callout">
              <p><strong>The run stopped on a problem.</strong> Carrying on starts it again from the step that failed.</p>
              <button className="btn" disabled={busy !== null} onClick={() => carryOn(false)}>
                {busy === "retry" ? "Starting…" : "Carry on from the failed step"}
              </button>
            </div>
          )}

          {(st.notices || []).length > 0 && (
            <div className="notices">
              <h3>Worth knowing</h3>
              {(st.notices || []).map((n, i) => (
                <p key={i} className={`note ${n.level === "warn" ? "warn" : ""}`}>{tidy(n.text)}</p>
              ))}
            </div>
          )}

          {finished ? (
            <details className="fold">
              <summary>What it did, step by step</summary>
              {stepList}
            </details>
          ) : (
            <>
              <h3>Step by step</h3>
              {stepList}
            </>
          )}

          {!finished && state !== "failed" && (
            <div className="callout quiet">
              <p>
                <strong>When it is done:</strong>{" "}
                {st.when_done || "The draft will play on this page and the Premiere package will be ready to download."}
              </p>
              <p className="muted">You can close this page. The run keeps going, and it will be here when you come back.</p>
            </div>
          )}
        </>
      )}

      <div className="row wrap foot">
        {mine && (run.machine === "up" || run.machine === "starting") && !finished && (
          <button className="btn subtle" disabled={busy !== null} onClick={() => act("stop")}>
            {busy === "stop" ? "Stopping…" : "Stop this run"}
          </button>
        )}
        {admin && run.machine === "up" && finished && (
          <button className="btn subtle" disabled={busy !== null} onClick={() => act("stop")}>
            Put the machine to sleep now
          </button>
        )}
        {admin && run.machine === "up" && (
          <button
            className="btn subtle"
            onClick={async () => setLog((await api<{ log: string }>(`/api/runs/${id}/log`).catch((e) => ({ log: String(e.message) }))).log)}
          >
            {log == null ? "Show the technical log" : "Refresh the log"}
          </button>
        )}
        {admin && (
          <button className="btn subtle danger apart" disabled={busy !== null} onClick={() => act("delete")}>
            Delete this run
          </button>
        )}
        {admin && (
          <span className="muted small">
            {run.id} · {run.type} machine{run.dollars != null ? ` · $${run.dollars.toFixed(2)} of machine time this month` : ""}
            {st?.cost?.ai_usd ? ` · $${st.cost.ai_usd.toFixed(2)} AI` : ""}
            {run.stopsAt && run.machine === "up" ? ` · sleeps ${clock(run.stopsAt)}` : ""}
          </span>
        )}
      </div>
      {admin && log != null && <pre className="log">{log}</pre>}
    </section>
  );
}
