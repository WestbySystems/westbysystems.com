"use client";
// "Compare two runs", under the list of videos: closed until somebody asks for it. Runs are listed by video, because
// two drafts can only be kept in step when both say the same script.
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { DraftInfo, RunSummary } from "@/lib/types";
import { api, clock, nice } from "./util";
import { at } from "./TestRender";

const key = (r: RunSummary) => (r.title || r.name || r.video).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Why a run cannot be picked, or null when it can.
function whyNot(r: RunSummary, info: DraftInfo | undefined, mine: boolean): string | null {
  if (info?.draft === false) return r.machine === "up" && (r.state === "running" || r.state === "starting" || r.state === "waiting") ? "No draft yet" : "Made no draft";
  if (r.machine === "stopping") return "Going to sleep";
  if (r.machine === "starting") return "No draft yet";
  if (r.machine === "asleep" && !mine) return "Asleep. Ask the owner to wake it";
  return null;
}

export default function ComparePicker({ runs, admin, me }: { runs: RunSummary[]; admin: boolean; me: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, DraftInfo> | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [going, setGoing] = useState(false);

  useEffect(() => {
    if (!open || drafts) return;
    let live = true;
    // Without an answer every run can still be picked; the compare page then says what is missing.
    api<{ drafts: Record<string, DraftInfo> }>("/api/compare/runs").then((r) => live && setDrafts(r.drafts)).catch(() => live && setDrafts({}));
    return () => {
      live = false;
    };
  }, [open, drafts]);

  const groups = useMemo(() => {
    const by = new Map<string, { name: string; runs: { r: RunSummary; no: string | null }[] }>();
    for (const r of runs) {
      if (r.machine === "gone") continue;
      const g = by.get(key(r)) || { name: nice(r.title || r.name), runs: [] };
      g.runs.push({ r, no: whyNot(r, drafts?.[r.id], admin || r.by === me) });
      by.set(key(r), g);
    }
    return [...by.entries()].map(([k, g]) => ({ k, ...g, ready: g.runs.filter((x) => !x.no).length }));
  }, [runs, drafts, admin, me]);
  const able = groups.filter((g) => g.ready >= 2);
  const alone = groups.filter((g) => g.ready < 2);

  // What is picked, oldest first: the older run is "Before".
  const chosen = picked.map((id) => runs.find((r) => r.id === id)).filter((r): r is RunSummary => Boolean(r)).sort((x, y) => (x.createdAt < y.createdAt ? -1 : 1));
  const video = chosen.length ? key(chosen[0]) : null;
  const asleep = chosen.filter((r) => r.machine === "asleep").length;

  function pick(r: RunSummary) {
    setPicked((had) => {
      if (had.includes(r.id)) return had.filter((x) => x !== r.id);
      const first = runs.find((x) => x.id === had[0]);
      if (!first || key(first) !== key(r)) return [r.id]; // another video: start again from this one
      return [...had.slice(-1), r.id];
    });
  }

  if (!open)
    return (
      <button type="button" className="cmp-open" aria-expanded={false} onClick={() => setOpen(true)}>
        Compare two runs
      </button>
    );

  return (
    <section className="cmp-pick" aria-label="Compare two runs">
      <div className="cmp-ph">
        <h2>Compare two runs</h2>
        <button type="button" className="linkish" onClick={() => { setOpen(false); setPicked([]); }}>Close</button>
      </div>
      <p className="muted">
        See two drafts side by side, playing in step. Pick two runs of the same video: they share a script, so every line lands
        at the same moment in both.
      </p>
      {!drafts ? (
        <p className="muted" role="status">Looking at which runs have a draft…</p>
      ) : able.length === 0 ? (
        <p className="note">No video has two drafts yet. When you have run the same video twice, both show up here.</p>
      ) : (
        able.map((g) => (
          <div key={g.k} className={`cmp-group ${video && video !== g.k ? "other" : ""}`} role="group" aria-label={g.name}>
            <h3>{g.name}{video && video !== g.k ? <span> · a different video</span> : null}</h3>
            <ul className="runs">
              {g.runs.map(({ r, no }) => {
                const place = chosen.findIndex((x) => x.id === r.id);
                const info = drafts[r.id];
                return (
                  <li key={r.id}>
                    <button type="button" className={`cmp-row ${place >= 0 ? "on" : ""}`} aria-pressed={place >= 0} disabled={Boolean(no)} onClick={() => pick(r)}>
                      <span className="cmp-tick" aria-hidden="true">{place >= 0 ? "✓" : ""}</span>
                      <span className="cmp-when">
                        <b>{clock(r.createdAt)}</b>
                        <small>{no || [info?.seconds ? `${at(info.seconds)} long` : null, r.machine === "asleep" ? "asleep" : null].filter(Boolean).join(" · ").replace(/^a/, "A") || "Has a draft"}</small>
                      </span>
                      {chosen.length === 2 && place >= 0 && <span className={`cmp-badge ${place ? "now" : ""}`}>{place ? "Now" : "Before"}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
      {drafts && able.length > 0 && alone.length > 0 && (
        <p className="muted small cmp-alone">Nothing to compare yet for {alone.map((g) => g.name).join(", ")}.</p>
      )}
      {able.length > 0 && drafts && (
        <div className="cmp-go">
          <button type="button" className="btn primary big" disabled={chosen.length !== 2 || going}
            onClick={() => { setGoing(true); router.push(`/compare?a=${chosen[0].id}&b=${chosen[1].id}`); }}>
            {going ? "Opening…" : "Compare"}
          </button>
          <span className="muted" role="status">
            {chosen.length === 0 ? "Pick two runs." : chosen.length === 1 ? `Now pick another run of ${nice(chosen[0].title || chosen[0].name)}.` : asleep ? `${asleep === 2 ? "Both are" : "One is"} asleep. You can wake ${asleep === 2 ? "them" : "it"} on the next page.` : ""}
          </span>
        </div>
      )}
    </section>
  );
}
