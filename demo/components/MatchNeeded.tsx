"use client";
// Owner only, shown while a run waits for the match: exactly what is needed and three ways to supply it.
import { useEffect, useState } from "react";
import type { MatchWanted } from "@/lib/types";
import { api } from "./util";

function hms(s: number | null): string {
  if (s == null) return "?";
  const t = Math.max(0, Math.round(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

export default function MatchNeeded({ id, busy, onRetry }: { id: string; busy: boolean; onRetry: () => void }) {
  const [wanted, setWanted] = useState<MatchWanted | null | undefined>(undefined);
  const [sent, setSent] = useState<number | null>(null); // upload progress, 0..1
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const command = `studio/runner/fetch_match.sh ${id}`;

  useEffect(() => {
    api<{ wanted: MatchWanted | null }>(`/api/runs/${id}/match`)
      .then((r) => setWanted(r.wanted))
      .catch(() => setWanted(null));
  }, [id]);

  async function upload(file: File) {
    setNote(null);
    setSent(0);
    try {
      const link = await api<{ url: string; method: string }>(`/api/runs/${id}/match`, { method: "POST", body: JSON.stringify({ fileName: file.name }) });
      await new Promise<void>((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open(link.method || "PUT", link.url);
        x.upload.onprogress = (e) => e.lengthComputable && setSent(e.loaded / e.total);
        x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`The machine refused the file (${x.status}).`)));
        x.onerror = () => reject(new Error("The upload could not reach the machine from this browser. Use the command on the Mac instead."));
        x.send(file);
      });
      setSent(1);
      // The runner only looks for the file when its start script runs, so run it again (harmless if the run is alive).
      await api(`/api/runs/${id}/retry`, { method: "POST", body: JSON.stringify({ retryMatch: false }) });
      setNote("The match file is on the machine and the run has been told to carry on. If the file is the wrong length, the match step will say so.");
    } catch (e: any) {
      setSent(null);
      setNote(e.message);
    }
  }

  return (
    <div className="callout">
      <p>
        <strong>The run is waiting for the match recording.</strong> YouTube would not hand it to the build machine. Everything that does not
        need the match has carried on.
      </p>
      <p className="note">
        The helper on the owner&apos;s Mac fetches it by itself and hands it over. A match it has not fetched before takes about 25
        minutes, so only use the steps below if nothing has happened after half an hour.
      </p>
      {wanted === undefined && <p className="muted">Reading what is needed…</p>}
      {wanted && (
        <p>
          Needed: {wanted.url ? <a className="ext" href={wanted.url} target="_blank" rel="noreferrer">{wanted.url}</a> : "the match video"} from{" "}
          <strong>{hms(wanted.start_second)}</strong> to <strong>{hms(wanted.end_second)}</strong>.
        </p>
      )}
      <ol className="ways">
        <li>
          <span>Ask YouTube once more from the build machine.</span>
          <button className="btn" disabled={busy} onClick={onRetry}>
            Try the match again
          </button>
        </li>
        <li>
          <span>
            Fetch it on the Mac and send it over. In the project folder, run: <code>{command}</code>
          </span>
          <button
            className="btn"
            onClick={() => navigator.clipboard.writeText(command).then(() => setCopied(true))}
          >
            {copied ? "Copied" : "Copy the command"}
          </button>
        </li>
        <li>
          <span>Or send a match file you already have from this computer.</span>
          <label className="btn filebtn">
            {sent != null && sent < 1 ? `Sending ${Math.round(sent * 100)}%` : "Choose a file"}
            <input type="file" accept="video/*,.mkv,.m4v" hidden disabled={sent != null && sent < 1} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
        </li>
      </ol>
      {note && <p className="note">{note}</p>}
    </div>
  );
}
