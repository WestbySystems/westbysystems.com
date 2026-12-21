// What people said about a run's videos: which of two test renders is better, whether a stretch is good, and the
// settings they ended on (CONTRACT.md section 11). It is kept twice: with the run, in a small file on its machine, and
// in one record per video in the private file store, which outlives the machine. The website is the only one that
// writes either; the pipeline never reads them. Nothing learns from them yet, and nothing here comes from a finished video.
import "server-only";
import { get, list, put } from "@vercel/blob";
import { HttpError } from "./auth";
import { readOwn, writeText } from "./boat";
import type { Pick as Choice, RunStatus, RunSummary, Signals } from "./types";

const PATH = "/home/user/studio/signals.json";
const SHELF = "signals/"; // in the private store: signals/<video id>.json
const MOST = 200; // of each kind, for one run
export const PICKS: Choice[] = ["this", "other", "same"];

type Run = { id: string; by: string; video: RunStatus["video"] | null | undefined };
export const runOf = (summary: RunSummary, status: RunStatus | null): Run => ({ id: summary.id, by: summary.by, video: status?.video });

const rows = <T,>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);

// What was said about this run so far. Whatever is read here is written back, so a read that fails is an error, and a
// file that is missing or broken is made up from the video's record: an answer must never be lost to a hiccup.
export async function readSignals(run: Run): Promise<Signals> {
  const text = await readOwn(run.id, PATH);
  let doc: Partial<Signals> | null = null;
  try {
    doc = text ? JSON.parse(text) : null;
  } catch {
    doc = null;
  }
  if (typeof doc !== "object") doc = null;
  if (!doc && shelfName(run)) doc = (await shelf(shelfName(run)!).catch(() => notNow()))?.doc?.runs?.[run.id] ?? null;
  return { version: 1, picks: rows(doc?.picks), thumbs: rows(doc?.thumbs), ended: doc?.ended ?? null, kept: doc?.kept === true, tried: doc?.tried };
}

function notNow(): never {
  throw new HttpError(409, "That could not be saved just now. Try again in a moment.");
}

// Where this run's video has its record, or null for a run that has none (a rehearsal, a video without an id).
function shelfName(run: Run): string | null {
  const video = run.video?.id || "";
  return /^[a-z0-9][a-z0-9-]{0,99}$/.test(video) && video !== "rehearsal" ? `${SHELF}${video}.json` : null;
}

async function shelf(name: string): Promise<{ doc: any; etag: string } | null> {
  const found = await get(name, { access: "private", useCache: false });
  if (!found || found.statusCode !== 200 || !found.stream) return null;
  return { doc: JSON.parse(await new Response(found.stream).text()), etag: found.blob.etag };
}

// Put this run's signals into its video's record; the other runs' stay as they are. Two people saving at once: the
// store refuses the one that read an older copy, and it reads again.
async function keep(run: Run, said: Pick<Signals, "picks" | "thumbs" | "ended">): Promise<boolean> {
  const name = shelfName(run);
  if (!name) return false;
  for (let k = 0; k < 3; k++) {
    try {
      const had = await shelf(name);
      const doc = { version: 1, video: { id: run.video!.id, name: run.video?.name || null }, runs: { ...(had?.doc?.runs || {}), [run.id]: { by: run.by, ...said } } };
      await put(name, JSON.stringify(doc, null, 1), {
        access: "private", addRandomSuffix: false, contentType: "application/json", ...(had ? { allowOverwrite: true, ifMatch: had.etag } : { allowOverwrite: false }),
      });
      return true;
    } catch (e) {
      console.error("signals", name, e instanceof Error ? e.message : e);
    }
  }
  return false;
}

async function save(run: Run, doc: Signals): Promise<Signals> {
  const { picks, thumbs, ended } = doc;
  const now: Signals = { version: 1, picks: picks.slice(-MOST), thumbs: thumbs.slice(-MOST), ended, kept: false, tried: new Date().toISOString() };
  now.kept = await keep(run, { picks: now.picks, thumbs: now.thumbs, ended });
  await writeText(run.id, PATH, JSON.stringify(now, null, 1));
  return now;
}

// One answer for each side-by-side render: picking again replaces the earlier one.
export async function savePick(run: Run, one: Omit<Signals["picks"][number], "at">): Promise<Signals> {
  const had = await readSignals(run);
  return save(run, { ...had, picks: [...had.picks.filter((p) => p.test !== one.test), { ...one, at: new Date().toISOString() }] });
}

// One answer for each stretch. good: null takes it back.
export async function saveThumb(run: Run, one: Omit<Signals["thumbs"][number], "at" | "good"> & { good: boolean | null }): Promise<Signals> {
  const had = await readSignals(run);
  const others = had.thumbs.filter((t) => t.key !== one.key);
  return save(run, { ...had, thumbs: one.good === null ? others : [...others, { ...one, good: one.good, at: new Date().toISOString() }] });
}

// The settings a finished run was made with. Written once for each time it finishes, and again only when the record
// could not be kept the last time.
export async function noteEnd(run: Run, status: RunStatus, had: Signals): Promise<Signals> {
  const at = status.finished_at;
  if (status.state !== "done" || !status.cut || !at || !shelfName(run)) return had;
  if (had.ended?.at === at && (had.kept || Date.now() - new Date(had.tried || 0).getTime() < 600_000)) return had; // tried again every ten minutes
  return save(run, { ...had, ended: { at, settings: status.cut.settings || {} } });
}

// Every video's record, for the owner.
export async function allSignals(): Promise<unknown[]> {
  const out: unknown[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: SHELF, cursor, limit: 200 });
    for (const b of page.blobs) {
      const one = await shelf(b.pathname);
      if (one) out.push(one.doc);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}
