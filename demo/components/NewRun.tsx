"use client";
// "Start a new video": paste the Drive link, see what is in the folder, press Start.
import { useState } from "react";
import { inUse, type Changed } from "@/lib/settings";
import type { CheckResult, StartRequest } from "@/lib/types";
import HelperLight from "./HelperLight";
import { api, nice } from "./util";

export type OwnerOptions = NonNullable<StartRequest["options"]>;

export default function NewRun({
  onStarted,
  ownerOptions,
  changed = {},
  pretend,
}: {
  onStarted: (id: string) => void;
  ownerOptions?: OwnerOptions; // only the owner's control panel passes these
  changed?: Changed; // the controls somebody moved under "Video style"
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
    const settings = inUse(changed);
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
        ...(Object.keys(settings).length ? { settings } : {}),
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
  const moved = Object.keys(inUse(changed)).length;
  const anyway = Boolean(ownerOptions?.startAnyway);
  const rowNote = (s: string) => Boolean(v && v.folders.some((f) => s.startsWith(`${f.name}: `)));
  const known = Boolean(check?.known);
  const oldLayout = Boolean(v && v.folders.some((f) => f.level === "error"));
  const empty = Boolean(v && v.folders.some((f) => f.found) && v.folders.every((f) => !f.count));
  const nothing = Boolean(v && !v.folders.some((f) => f.count));
  const copy = v?.scriptCopy || null; // a Markdown copy of the script in the folder stands in for a missing link
  const ready = Boolean(v && (pretend || anyway || known || (!empty && !nothing && (script.trim() || copy) && match.trim())));

  return (
    <section className="card">
      <h2>Start a new video</h2>
      <ol className="flow" aria-label="How it works">
        <li className={!check ? "on" : "was"}><b>1</b> Paste your Drive folder link</li>
        <li className={check && !ready ? "on" : ready ? "was" : ""}><b>2</b> Add the script and match links</li>
        <li className={ready ? "on" : ""}><b>3</b> Start</li>
      </ol>
      <p className="muted">Have three links ready: the Drive folder, the XMind script and the match on YouTube. Nothing starts until you press Start.</p>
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
            {nice(v.name)}
            {v.mapAndTeams && <span className="muted"> · {v.mapAndTeams}</span>}
            {check!.kind === "top" && check!.videos.length > 1 && (
              <button className="linkish" onClick={() => setCheck({ ...check!, video: null })}>
                choose another
              </button>
            )}
          </h3>
          {!known && (
          <ul className="folders">
            {v.folders.map((f) => (
              <li key={f.name} className={known ? "ok" : f.level === "error" ? "warn" : f.level}>
                <span className="mark">{known ? "–" : f.level === "error" || f.level === "warn" ? "!" : f.count ? "✓" : "–"}</span>
                <span className="fname">{f.name}</span>
                <span className="fcount">{f.found ? `${f.count} file${f.count === 1 ? "" : "s"}` : "no folder"}</span>
                <span className="fnote">{known && f.level === "error" ? "Studio knows where these are." : f.note || f.examples.join(", ") + (f.count > f.examples.length ? ", …" : "")}</span>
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
          )}
          {known ? (
            <p className="note">
              Studio knows this video. Its recordings, script and match are all found, so it is ready to start.
            </p>
          ) : empty || nothing ? (
            <p className="note bad">The folders are there but they are empty. Add the recordings in Drive, then check again.</p>
          ) : (
            oldLayout && (
              <p className="note warn">
                This folder is not in the standard layout. That is fine: Studio sorts the files out itself when the run starts. If a
                recording you expected is missing from the list above, add it in Drive and check again.
              </p>
            )
          )}
          {!known && [...check!.warnings, ...check!.problems].filter((w) => !rowNote(w)).map((w) => (
            <p key={w} className="note warn">{w}</p>
          ))}

          {!known && (
            <>
              <label>
                Script link <span className="hint">the XMind share link for this video</span>
                <input type="url" value={script} onChange={(e) => setScript(e.target.value)} placeholder="https://app.xmind.com/share/…" />
              </label>
              {copy && !script.trim() && (
                <p className="note">
                  No script link, so the run reads the copy in the folder ({copy}). The XMind link is better: it keeps the bubble colours.
                </p>
              )}
              <label>
                Match link <span className="hint">the full match on YouTube</span>
                <input type="url" value={match} onChange={(e) => setMatch(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
              </label>
            </>
          )}

          <div className="startbar">
            <button className="btn primary" disabled={!ready || busy !== null} onClick={start}>
              {busy === "start" ? "Starting…" : "Start the run"}
            </button>
            <span className="muted">
              {pretend
                ? "Rehearsal mode: this plays a two-minute practice run and builds nothing."
                : anyway && (empty || (!script.trim() && !copy) || !match.trim())
                ? "Owner override is on: this starts even without the links."
                : ready
                ? "A full run usually takes 1.5 to 2.5 hours. You can close this page; it keeps going."
                : empty || nothing
                  ? "Add the recordings in Drive, then check again."
                  : copy
                    ? "Add the match link to start."
                    : "Add the script and match links to start."}
            </span>
          </div>
          {moved > 0 && (
            <p className="note">
              This run uses your video style: {moved} setting{moved === 1 ? " is" : "s are"} changed from today&apos;s value{moved === 1 ? "" : "s"}.
            </p>
          )}
          {!pretend && <HelperLight />}
        </div>
      )}
    </section>
  );
}
