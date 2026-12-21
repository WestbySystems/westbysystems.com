"use client";
// "New video" in three stages: Folder (paste the Drive link), Set up (links and video style), Start.
import { useState, type ReactNode } from "react";
import { inUse, type Changed } from "@/lib/settings";
import type { CheckResult, RunSummary, StartRequest } from "@/lib/types";
import VideoStyle from "./VideoStyle";
import { api, nice } from "./util";

export type OwnerOptions = NonNullable<StartRequest["options"]>;

export default function NewRun({
  onStarted,
  ownerOptions,
  changed = {},
  onChange,
  runs = null,
  owner,
  pretend,
  full,
}: {
  onStarted: (id: string) => void;
  ownerOptions?: OwnerOptions; // only the owner's control panel passes these
  changed?: Changed; // the controls somebody moved under "Video style"
  onChange?: (c: Changed) => void; // given: the video style sliders sit in Set up, just above Start
  runs?: RunSummary[] | null; // for the AI bill on the sliders (owner only)
  owner?: boolean; // shows the owner-only sliders and the AI bill
  pretend?: boolean; // the site is in pretend mode: Start plays a fake run, so any folder will do
  full?: boolean; // drawn as its own page (the page gives the title), not as one card
}) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<"check" | "start" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [failedAt, setFailedAt] = useState<"check" | "start" | null>(null); // where to show the problem: by the box that caused it
  const [advanced, setAdvanced] = useState(false); // the Advanced settings page is open in place of the sliders
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [script, setScript] = useState("");
  const [match, setMatch] = useState("");
  // Set up and Start can be looked at before any folder is checked. Start stays off until a real folder is found.
  const [look, setLook] = useState(false);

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
      setFailedAt("check");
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
      setFailedAt("start");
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

  // In its own page each part is a card of its own, so the sliders sit on the page and not inside a white box.
  const box = (node: ReactNode, cls = "") => (full ? <section className={`card ${cls}`}>{node}</section> : node);

  // Each stage can be tapped: it opens Set up and Start even with no folder yet, and goes to that part of the page.
  const goTo = (where: "folder" | "setup" | "start") => {
    if (where !== "folder") setLook(true);
    setTimeout(() => {
      if (where === "folder") window.scrollTo({ top: 0, behavior: "smooth" });
      else document.getElementById(`nr-${where}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  };
  const stages = (
    <ol className="flow" aria-label="Stages">
      <li className={!v && !look ? "on" : v ? "was" : ""}>
        <button type="button" onClick={() => goTo("folder")}>Folder</button>
      </li>
      <li className={v ? (ready ? "was" : "on") : look ? "on" : ""}>
        <button type="button" onClick={() => goTo("setup")}>Set up</button>
      </li>
      <li className={ready ? "on" : ""}>
        <button type="button" onClick={() => goTo("start")}>Start</button>
      </li>
    </ol>
  );
  const open = Boolean(v || look); // Set up and Start are on the page

  const folder = (
    <>
      <form
        id="nr-folder"
        className="nr-folder"
        onSubmit={(e) => {
          e.preventDefault();
          if (link.trim()) runCheck();
        }}
      >
        <label htmlFor="nr-link">Drive folder</label>
        <div className="row">
          <input
            id="nr-link"
            type="url"
            placeholder="https://drive.google.com/drive/folders/…"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <button className={`btn ${v ? "" : "primary"}`} disabled={!link.trim() || busy !== null}>
            {busy === "check" ? "Looking…" : "Check folder"}
          </button>
        </div>
      </form>
      {problem && failedAt !== "start" && <p className="note bad">{problem}</p>}
      {!v && !look && (
        <button type="button" className="ul nr-look" onClick={() => goTo("setup")}>
          Look at Set up and Start first
        </button>
      )}
    </>
  );

  const choose = check && !v && (check.videos.length > 1 || check.problems.length > 0) && (
    <>
      {check.videos.length > 1 && (
        <div className="found">
          <h3>This folder holds {check.videos.length} videos. Which one?</h3>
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
      {check.problems.map((p) => (
        <p key={p} className="note bad">{p}</p>
      ))}
    </>
  );

  const found = v && (
    <div className="found">
      <h3 className="nr-gh">
        <span>
          Found: {nice(v.name)}
          {v.mapAndTeams && <span className="muted"> · {v.mapAndTeams}</span>}
        </span>
        {check!.kind === "top" && check!.videos.length > 1 && (
          <button className="linkish" onClick={() => setCheck({ ...check!, video: null })}>
            Choose another
          </button>
        )}
      </h3>
      {!known && (
        <ul className="folders">
          {v.folders.map((f) => (
            <li key={f.name} className={f.level === "error" ? "warn" : f.level}>
              <span className="mark">{f.level === "error" || f.level === "warn" ? "!" : f.count ? "✓" : "–"}</span>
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
      )}
      {known ? (
        <p className="note">Studio knows this video. Its recordings, script and match are all found, so it is ready to start.</p>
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
    </div>
  );

  // A video Studio already knows needs no links.
  const links = ((v && !known) || (!v && look)) && (
    <div className="nr-links" id="nr-setup">
      <h3>Links</h3>
      {!v && <p className="note">No folder checked yet. These fill in by themselves once a Drive folder is found.</p>}
      <label>
        Script <span className="hint">the XMind share link for this video</span>
        <input type="url" value={script} onChange={(e) => setScript(e.target.value)} placeholder="https://app.xmind.com/share/…" />
      </label>
      {copy && !script.trim() && (
        <p className="note">No script link, so the run reads the copy in the folder ({copy}). The XMind link is better: it keeps the bubble colours.</p>
      )}
      <label>
        Match <span className="hint">the full match on YouTube</span>
        <input type="url" value={match} onChange={(e) => setMatch(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
      </label>
    </div>
  );

  // Start and its one line. With the sliders it goes under them, as their footer.
  const startBlock = open && (
    <div className="nr-start" id="nr-start">
      {problem && failedAt === "start" && <p className="note bad">{problem}</p>}
      {moved > 0 && (
        <p className="note">
          This run uses your video style: {moved} setting{moved === 1 ? " is" : "s are"} changed from today&apos;s value{moved === 1 ? "" : "s"}.
        </p>
      )}
      <div className="startbar">
        <button className={`btn primary ${full ? "big" : ""}`} disabled={!ready || busy !== null} onClick={start}>
          {busy === "start" ? "Starting…" : "Start"}
        </button>
        <span className="muted">
          {!v
            ? "Check a Drive folder first. Until then you can look around and set the sliders."
            : pretend
            ? "Rehearsal mode: this plays a two-minute practice run and builds nothing."
            : anyway && (empty || (!script.trim() && !copy) || !match.trim())
            ? "Owner override is on: this starts even without the links."
            : ready
            ? "Takes 1.5 to 2.5 hours. You can close this page; it keeps going."
            : empty || nothing
              ? "Add the recordings in Drive, then check again."
              : copy
                ? "Add the match link to start."
                : "Add the script and match links to start."}
        </span>
      </div>
    </div>
  );

  const style = open && onChange && (
    <VideoStyle changed={changed} onChange={onChange} runs={runs} owner={owner} footer={startBlock} onAdvanced={setAdvanced} />
  );

  if (full)
    return (
      <div className="newrun">
        {/* While Advanced settings is open it is the whole page; the folder and links come back after. */}
        {!(style && advanced) && (
          <>
            {stages}
            {box(folder, "nr-step")}
            {choose && box(choose, "nr-step")}
            {found && box(found, "nr-step")}
            {links && box(links, "nr-step")}
          </>
        )}
        {style || startBlock}
      </div>
    );

  return (
    <section className="card newrun">
      <h2>Start a new video</h2>
      {stages}
      {folder}
      {choose}
      {open && (
        <>
          {found}
          {links}
          {style || startBlock}
        </>
      )}
    </section>
  );
}
