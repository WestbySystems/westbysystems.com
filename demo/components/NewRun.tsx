"use client";
// "Start a new video": paste the Drive link, see what is in the folder, press Start.
import { useState } from "react";
import type { CheckResult, StartRequest } from "@/lib/types";
import { api } from "./util";

export type OwnerOptions = NonNullable<StartRequest["options"]>;

export default function NewRun({
  onStarted,
  ownerOptions,
  pretend,
}: {
  onStarted: (id: string) => void;
  ownerOptions?: OwnerOptions; // only the owner's control panel passes these
  pretend?: boolean; // the site is in pretend mode: Start plays a fake run, so any folder will do
}) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<"check" | "start" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [script, setScript] = useState("");
  const [match, setMatch] = useState("");

  async function runCheck(videoId?: string) {
    setBusy("check");
    setProblem(null);
    try {
      const r = await api<{ result: CheckResult }>("/api/check", { method: "POST", body: JSON.stringify({ link, videoId }) });
      setCheck(r.result);
      setScript(r.result.video?.scriptUrl || "");
      setMatch(r.result.video?.matchUrl || "");
    } catch (e: any) {
      setCheck(null);
      setProblem(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function start() {
    if (!check?.video) return;
    setBusy("start");
    setProblem(null);
    try {
      const body: StartRequest = {
        folderUrl: link,
        folderId: check.folderId,
        topFolderId: check.topFolderId,
        stockFolderId: check.stockFolderId,
        videoFolder: check.video.name,
        videoFolderId: check.video.id,
        scriptUrl: script || null,
        matchUrl: match || null,
        mapAndTeams: check.video.mapAndTeams,
        options: ownerOptions,
      };
      const r = await api<{ id: string }>("/api/runs", { method: "POST", body: JSON.stringify(body) });
      setCheck(null);
      setLink("");
      onStarted(r.id);
    } catch (e: any) {
      setProblem(e.message);
    } finally {
      setBusy(null);
    }
  }

  const v = check?.video;
  const anyway = Boolean(ownerOptions?.startAnyway);
  const ready = Boolean(v && (pretend || anyway || (!check!.problems.length && script.trim() && match.trim())));

  return (
    <section className="card">
      <h2>Start a new video</h2>
      <p className="muted">Paste the link to your Google Drive folder. Nothing starts until you press Start.</p>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (link.trim()) runCheck();
        }}
      >
        <input
          type="url"
          placeholder="https://drive.google.com/drive/folders/…"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          aria-label="Google Drive folder link"
        />
        <button className="btn" disabled={!link.trim() || busy !== null}>
          {busy === "check" ? "Looking…" : "Check my folder"}
        </button>
      </form>
      {problem && <p className="note bad">{problem}</p>}

      {check && !v && check.videos.length > 1 && (
        <div className="found">
          <h3>Which video?</h3>
          <div className="choices">
            {check.videos.map((x) => (
              <button key={x.id} className="choice" onClick={() => runCheck(x.id)} disabled={busy !== null}>
                <strong>{x.name}</strong>
                {x.status && <span className="tag">{x.status}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      {check && !v && check.problems.map((p) => (
        <p key={p} className="note bad">{p}</p>
      ))}

      {v && (
        <div className="found">
          <h3>
            {v.name}
            {v.mapAndTeams && <span className="muted"> · {v.mapAndTeams}</span>}
            {check!.kind === "top" && check!.videos.length > 1 && (
              <button className="linkish" onClick={() => setCheck({ ...check!, video: null })}>
                choose another
              </button>
            )}
          </h3>
          <ul className="folders">
            {v.folders.map((f) => (
              <li key={f.name} className={f.level}>
                <span className="mark">{f.level === "error" ? "✕" : f.level === "warn" ? "!" : f.count ? "✓" : "–"}</span>
                <span className="fname">{f.name}</span>
                <span className="fcount">{f.found ? `${f.count} file${f.count === 1 ? "" : "s"}` : "no folder"}</span>
                <span className="fnote">{f.note || f.examples.join(", ") + (f.count > f.examples.length ? ", …" : "")}</span>
              </li>
            ))}
            {check!.stockCount != null && (
              <li className="ok">
                <span className="mark">{check!.stockCount ? "✓" : "–"}</span>
                <span className="fname">Stock</span>
                <span className="fcount">{check!.stockCount} item{check!.stockCount === 1 ? "" : "s"}</span>
                <span className="fnote">Shared by every video.</span>
              </li>
            )}
          </ul>
          {check!.warnings.map((w) => (
            <p key={w} className="note warn">{w}</p>
          ))}
          {check!.problems.map((p) => (
            <p key={p} className="note bad">{p}</p>
          ))}

          <label>
            Script link (XMind share link)
            <input type="url" value={script} onChange={(e) => setScript(e.target.value)} placeholder="https://app.xmind.com/share/…" />
          </label>
          <label>
            Match link (the match on YouTube)
            <input type="url" value={match} onChange={(e) => setMatch(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
          </label>

          <div className="startbar">
            <button className="btn primary" disabled={!ready || busy !== null} onClick={start}>
              {busy === "start" ? "Starting…" : "Start the run"}
            </button>
            <span className="muted">
              {pretend
                ? "Rehearsal mode: this plays a two-minute practice run and builds nothing."
                : anyway && (check!.problems.length || !script.trim() || !match.trim())
                ? "Owner override is on: this starts even though the folder check found problems."
                : ready
                ? "A full run takes about an hour. You can close this page; it keeps going."
                : check!.problems.length
                  ? "Fix the items marked ✕ in Drive, then check again."
                  : "Add the script and match links to start."}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
