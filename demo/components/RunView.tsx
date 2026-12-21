"use client";
// One run, live: one card that says what is happening now, the one thing to press, and the rest folded away.
import { useCallback, useEffect, useRef, useState } from "react";
import { testing, testsOf } from "@/lib/tests";
import type { RunDetail, Step } from "@/lib/types";
import CutBar from "./CutBar";
import HelperLight from "./HelperLight";
import MatchNeeded from "./MatchNeeded";
import { ago, api, between, clock, size, span, nice, tidy } from "./util";

const MARK: Record<Step["state"], string> = { todo: "", running: "", done: "✓", skipped: "–", waiting: "!", failed: "✕" };

export default function RunView({ id, admin, me, onChanged }: { id: string; admin: boolean; me?: string; onChanged: () => void }) {
  const [run, setRun] = useState<RunDetail | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string | null>(null);
  const [draftSrc, setDraftSrc] = useState<string | null>(null);
  const [look, setLook] = useState(0); // counted up to start looking every few seconds again
  const [menu, setMenu] = useState(false); // the "•••" menu is open
  const [showSteps, setShowSteps] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuBox = useRef<HTMLDivElement | null>(null);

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
    setRun(null);
    setDraftSrc(null);
    setLog(null);
    setMenu(false);
    setShowSteps(false);
  }, [id]);

  // A click anywhere outside the open menu, or Escape, closes it.
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => {
      if (menuBox.current && !menuBox.current.contains(e.target as Node)) setMenu(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [menu]);

  useEffect(() => {
    let live = true;
    const tick = async () => {
      const r = await load();
      if (!live) return;
      const s = r?.status?.state;
      const rendering = r?.machine === "up" && testing(r.status);
      const settled = r && !rendering && (r.machine === "asleep" || r.machine === "gone" || s === "done" || s === "failed");
      timer.current = setTimeout(tick, settled ? 60000 : 4000);
    };
    tick();
    return () => {
      live = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [id, load, look]);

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

  // "Make": the run stopped at Ready; render the draft and build the package from its current settings.
  async function make() {
    setBusy("make");
    try {
      await api(`/api/runs/${id}/make`, { method: "POST", body: JSON.stringify({}) });
      setDraftSrc(null); // a draft made after this is a new file: the player must not keep an older link
      await load();
      onChanged();
    } catch (e: any) {
      setProblem(e.message);
    } finally {
      setBusy(null);
    }
  }

  // A control was moved at Ready: build the cut again with these settings and stop at Ready again.
  async function rebuild(settings: Record<string, boolean | number | string>) {
    await api(`/api/runs/${id}/make`, { method: "POST", body: JSON.stringify({ settings, stay: true }) });
    await load();
  }

  // A test render was asked for: look until the machine has taken it up, then every few seconds (see tick).
  async function testStarted() {
    setBusy("test");
    for (let k = 0; k < 5; k++) {
      await new Promise((r) => setTimeout(r, 1500));
      const r = await load();
      if ((r?.status?.tests || [])[0]?.state === "running") break;
    }
    setBusy(null);
    setLook((n) => n + 1);
  }

  async function act(what: "stop" | "wake" | "delete") {
    setMenu(false);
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

  async function readLog() {
    setMenu(false);
    setLog((await api<{ log: string }>(`/api/runs/${id}/log`).catch((e) => ({ log: String(e.message) }))).log);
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

  if (!run) {
    return (
      <div className="run">
        <section className="card hero">{problem ? <p className="note bad">{problem}</p> : <p className="sub">Loading the run…</p>}</section>
      </div>
    );
  }

  const st = run.status;
  const steps = st?.steps || [];
  const done = steps.filter((s) => s.state === "done" || s.state === "skipped").length;
  const pct = Math.round(100 * Math.min(1, Math.max(0, st?.progress ?? (steps.length ? done / steps.length : 0))));
  const state = st?.state;
  const up = run.machine === "up";
  const live = Boolean(st) && up; // the run's own report is shown only while its machine is on
  const finished = live && state === "done";
  const failed = live && state === "failed";
  const ready = live && state === "waiting" && Boolean(st?.ready); // stopped at Ready: waits for Make, not for the match
  const match = live && state === "waiting" && !st?.ready; // waiting for the match recording
  const out = st?.outputs;
  const rendering = testing(st);
  const mine = admin || (me != null && run.by === me);
  const stuck = steps.find((s) => s.state === "failed");
  const started = st?.started_at || run.createdAt;
  const who = run.by && run.by.length <= 14 ? ` by ${run.by.charAt(0).toUpperCase()}${run.by.slice(1)}` : "";

  // The hero: a tone, one headline, one line under it, and a progress bar while it works.
  let tone = "go";
  let head = "Working";
  let sub = "";
  let bar: "pct" | "indet" | null = null;
  if (run.machine === "asleep") {
    tone = "off";
    head = "This run is asleep";
    sub = "Everything it made is kept for 14 days from when it went to sleep. Wake it to watch the draft or download the Premiere package; it goes back to sleep by itself after six hours.";
  } else if (run.machine === "stopping") {
    tone = "off";
    head = "Going to sleep";
    sub = "That takes a minute or two. Everything it made is kept for 14 days, and you can wake it again from this page.";
  } else if (run.machine === "gone") {
    tone = "bad";
    head = "This run's machine is gone";
    sub = "This run's machine no longer exists, so its files are gone.";
  } else if (run.machine === "starting") {
    head = "Starting the build machine";
    sub = "This takes under a minute. Then it copies your Drive folder and gets to work.";
    bar = "indet";
  } else if (!st) {
    tone = run.setupStatus === "failed" ? "bad" : "go";
    head = run.setupStatus === "failed" ? "The run could not start" : "The machine is on and getting ready";
    sub = run.setupStatus === "failed" ? "The owner can see the reason in the control panel." : run.statusProblem || "The first progress report arrives in a few seconds.";
    bar = run.setupStatus === "failed" ? null : "indet";
  } else if (finished) {
    tone = "ok";
    head = !out?.draft && !out?.premiere_zip ? "Finished. The chosen steps are done." : "Your draft is ready";
    sub = [st.finished_at && `Finished ${clock(st.finished_at)}`, st.finished_at && `took ${between(st.started_at, st.finished_at)}`].filter(Boolean).join(" · ");
  } else if (failed) {
    tone = "bad";
    head = stuck ? `Stopped at ${stuck.title}` : "Stopped on a problem";
    sub = admin ? "Carrying on starts it again from the step that failed." : st.headline || `${done} of ${steps.length} steps done.`;
  } else if (ready) {
    head = "The cut is ready";
    sub = "Nothing is rendered yet. Tune it, then make the draft.";
  } else if (match) {
    tone = "warn";
    head = "Waiting for the match";
    sub = "YouTube would not hand the match to the build machine. Everything that does not need the match has carried on.";
  } else {
    head = st.headline || "Working";
    sub = [
      steps.length > 0 && `Step ${Math.min(steps.length, done + 1)} of ${steps.length}`,
      st.eta_seconds != null && st.eta_seconds > 0 && `about ${span(st.eta_seconds)} left`,
      st.updated_at && `last report ${ago(st.updated_at)}`,
    ].filter(Boolean).join(" · ");
    bar = "pct";
  }

  // The "•••" menu: what is needed less often. Each item keeps the rule it had.
  const canStop = mine && (run.machine === "up" || run.machine === "starting") && state !== "done";
  const canSleep = admin && up && finished;
  const canLog = admin && up;
  const hasMenu = canStop || canSleep || canLog || admin;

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

  const req = st?.requests;
  const reqDone = req ? req.states.find((s) => s.state === "done")?.count ?? 0 : 0;
  const reqLeft = req ? req.states.find((s) => s.state === "left for the editor")?.count : undefined;

  return (
    <div className="run">
      <section className={`card hero ${tone}`}>
        <div className="herotop">
          <p className="eyebrow">
            {nice(st?.video?.name || run.name)}
            <span className="when"> · Started {clock(started)} ({ago(started)}){who}</span>
          </p>
          {hasMenu && (
            <div className="more" ref={menuBox}>
              <button type="button" className="morebtn" aria-label="More" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
                •••
              </button>
              {menu && (
                <div className="runmenu" role="menu">
                  {canLog && (
                    <button type="button" role="menuitem" className="mi" onClick={readLog}>
                      {log == null ? "Technical log" : "Refresh the technical log"}
                    </button>
                  )}
                  {canLog && log != null && (
                    <button type="button" role="menuitem" className="mi" onClick={() => { setLog(null); setMenu(false); }}>
                      Hide the technical log
                    </button>
                  )}
                  {canStop && (
                    <button type="button" role="menuitem" className="mi" disabled={busy !== null} onClick={() => act("stop")}>
                      {busy === "stop" ? "Stopping…" : "Stop this run"}
                    </button>
                  )}
                  {canSleep && (
                    <button type="button" role="menuitem" className="mi" disabled={busy !== null} onClick={() => act("stop")}>
                      Put the machine to sleep now
                    </button>
                  )}
                  {admin && (
                    <button type="button" role="menuitem" className="mi danger" disabled={busy !== null} onClick={() => act("delete")}>
                      Delete run
                    </button>
                  )}
                  {admin && (
                    <p className="mfoot">
                      {run.id} · {run.type} machine{run.dollars != null ? ` · $${run.dollars.toFixed(2)} of machine time this month` : ""}
                      {st?.cost?.ai_usd ? ` · $${st.cost.ai_usd.toFixed(2)} AI` : ""}
                      {run.stopsAt && up ? ` · sleeps ${clock(run.stopsAt)}` : ""}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        <h1>{head}</h1>
        {sub && <p className="sub">{sub}</p>}
        {bar === "indet" && <div className="bar indet"><i /></div>}
        {bar === "pct" && (
          <div className="barrow">
            <div className="bar"><i style={{ width: `${pct}%` }} /></div>
            <span className="pct">{pct}%</span>
          </div>
        )}
        {admin && up && !st && run.setupError && <pre className="log">{run.setupError}</pre>}
      </section>

      {problem && <p className="note bad">{problem}</p>}

      {/* The one thing to press, for the states that have one. */}
      {run.machine === "asleep" && (
        <div className="acts">
          {mine ? (
            <button className="btn primary big" disabled={busy !== null} onClick={() => act("wake")}>
              {busy === "wake" ? "Waking…" : "Wake it"}
            </button>
          ) : (
            <p className="hint">The person who started this run, or the owner, can wake it.</p>
          )}
        </div>
      )}
      {failed && (
        <>
          {admin && (
            <div className="acts">
              <button className="btn primary big" disabled={busy !== null} onClick={() => carryOn(false)}>
                {busy === "retry" ? "Starting…" : "Carry on"}
              </button>
            </div>
          )}
          {stuck?.problem && <p className="hint">What went wrong: {stuck.problem}</p>}
        </>
      )}

      {live && st && (
        <>
          {(finished || out?.draft) && (
            <section className="results">
              {!finished && <p className="hint">The draft is ready to watch now. The run is still finishing the last steps.</p>}
              {draftSrc ? (
                <video controls preload="metadata" src={draftSrc} onError={() => setDraftSrc(null)} />
              ) : (
                <div className="noplayer">{out?.draft ? "Loading the draft…" : "This run made no draft video."}</div>
              )}
              {(out?.premiere_zip || out?.draft) && (
                <div className="acts">
                  {out?.premiere_zip && (
                    <button className="btn primary big" disabled={busy !== null} onClick={() => download("premiere")}>
                      Download Premiere package{out.premiere_bytes ? ` (${size(out.premiere_bytes)})` : ""}
                    </button>
                  )}
                  {out?.draft && (
                    <button className="btn" disabled={busy !== null} onClick={() => download("draft")}>
                      Download the draft{out.draft_seconds ? ` (${span(out.draft_seconds)})` : ""}
                    </button>
                  )}
                </div>
              )}
              {out?.premiere_zip && (
                <p className="hint">
                  The Premiere package is for your editor. Send them this one .zip file as it is (for example, put the .zip itself on
                  Drive): do not unzip it and share the folder, because Drive hands a folder back in several pieces and files can go
                  missing on the way. Your editor unzips it, then in Premiere chooses File &gt; Import and picks the .xml file
                  inside. It is a big download. If it stops part-way, press the button again.
                </p>
              )}
              {finished && run.stopsAt && (
                <p className="hint">
                  These files stay ready until {clock(run.stopsAt)}. After that, press &quot;Wake it&quot; here to get them back (kept 14 days).
                </p>
              )}
            </section>
          )}

          {match && <HelperLight />}
          {match && admin && <MatchNeeded id={id} busy={busy !== null} onRetry={() => carryOn(true)} />}
          {match && !admin && (
            <p className="hint">
              Studio is fetching it another way. That usually sorts itself out within half an hour. Nothing made so far is lost.
            </p>
          )}

          {st.cut && !failed && (
            <CutBar key={id} run={id} cut={st.cut} tests={testsOf(st)} picks={run.picks} thumbs={run.thumbs} finishedAt={finished && out?.draft ? st.finished_at : null} ready={ready} mine={mine}
              working={busy !== null || rendering || (!ready && !finished)} onBuild={rebuild} onTest={testStarted} />
          )}

          {ready && (
            <div className="acts makeit">
              {mine ? (
                <button className="btn primary big" disabled={busy !== null || rendering} onClick={make}>
                  {busy === "make" ? "Starting…" : rendering ? "Rendering a test first…" : "Make the draft"}
                </button>
              ) : (
                <p className="hint">The person who started this run, or the owner, can press Make.</p>
              )}
              <p className="hint">
                Renders the draft and builds the Premiere package from the settings this run has now. It reuses the AI&apos;s saved work,
                so no AI is paid again.
              </p>
            </div>
          )}

          {req && (
            <section className="group">
              <h3>For your editor</h3>
              {req.total === 0 ? (
                <div className="rlist">
                  <div className="rrow"><span className="rt"><b>Script requests</b><small>Your script has no requests for your editors.</small></span></div>
                </div>
              ) : (
                <details className="rlist reqs">
                  <summary className="rrow">
                    <span className="rt">
                      <b>Script requests</b>
                      {reqLeft != null && <small>{reqLeft} left for your editor</small>}
                    </span>
                    <span className="rr">{reqDone} of {req.total} done</span>
                  </summary>
                  <div className="inner">
                    <ul className="tally">
                      {req.states.map((s) => (
                        <li key={s.state}><strong>{s.count}</strong> {s.name}</li>
                      ))}
                    </ul>
                    {req.kinds.length > 0 && (
                      <div className="kinds">
                        {req.kinds.map((k) => (
                          <div key={k.kind} className="kind">
                            <b>{k.name}</b>
                            <span className="rbar" aria-hidden="true">
                              <i className="d" style={{ flexGrow: k.done }} />
                              <i className="p" style={{ flexGrow: k.partly }} />
                              <i className="l" style={{ flexGrow: k.left }} />
                              <i className="u" style={{ flexGrow: k.under_clip }} />
                            </span>
                            <small>{k.done} done · {k.partly} partly done · {k.left} left for your editor · {k.under_clip} under a clip you delivered</small>
                          </div>
                        ))}
                        <p className="hint">
                          A request that asks for two things is counted under both, so these add up to more than the total. The kinds
                          are sorted by keyword rules, which are right most of the time, not always.
                        </p>
                      </div>
                    )}
                    {(req.left.length > 0 || req.left_more > 0) && (
                      <details className="fold said">
                        <summary>Read the requests left for your editor</summary>
                        <ul>
                          {req.left.map((r, i) => (
                            <li key={i}>
                              <strong>{r.where}{r.clock ? ` (${r.clock} in the draft)` : ""}:</strong> {r.words}
                              <span className="muted"> · {r.why}</span>
                            </li>
                          ))}
                        </ul>
                        {req.left_more > 0 && <p className="muted">And {req.left_more} more that do not fit on this page.</p>}
                      </details>
                    )}
                  </div>
                </details>
              )}
            </section>
          )}

          {((st.notices || []).length > 0 || (st.report_card || []).length > 0) && (
            <section className="group">
              <h3>Worth knowing</h3>
              <div className="rlist">
                {(st.notices || []).map((n, i) => (
                  <div key={i} className={`rrow notice ${n.level === "warn" ? "warn" : ""}`}>
                    <span className="lampdot" aria-hidden="true" />
                    <div className="rt">
                      <span>{tidy(n.text)}</span>
                      {(n.lines || []).length > 0 && (
                        <details className="fold said">
                          <summary>{(n.lines || []).length === 1 ? "Read the line" : "Read the lines"}</summary>
                          <ul>
                            {(n.lines || []).map((l, k) => (
                              <li key={k}><strong>{l.where}:</strong> {l.words}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                  </div>
                ))}
                {(st.report_card || []).length > 0 && (
                  <details className="rrow card-fold">
                    <summary>How well the match was read</summary>
                    {(st.report_card || []).map((r, i) => (
                      <p key={i}>
                        <strong>{r.name}:</strong> {r.measured ? r.text : `not measured. ${r.why || ""}`}
                        {admin && r.measured && r.source && <span className="muted"> (from {r.source})</span>}
                      </p>
                    ))}
                  </details>
                )}
              </div>
            </section>
          )}

          {steps.length > 0 && (finished ? (
            <details className="stepsfold">
              <summary>What it did, step by step</summary>
              {stepList}
            </details>
          ) : (
            <>
              <div className="acts">
                <button type="button" className="btn" aria-expanded={showSteps} onClick={() => setShowSteps(!showSteps)}>
                  {showSteps ? "Hide the steps" : "Show the steps"}
                </button>
              </div>
              {showSteps && <div className="stepsbox">{stepList}</div>}
            </>
          ))}

          {!finished && !failed && !ready && (
            <p className="hint">
              When it is done: {st.when_done || "The draft will play on this page and the Premiere package will be ready to download."} You can
              close this page. The run keeps going, and it will be here when you come back.
            </p>
          )}
        </>
      )}

      {admin && log != null && <pre className="log">{log}</pre>}
    </div>
  );
}
