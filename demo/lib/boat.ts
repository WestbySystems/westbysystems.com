// Everything the website asks of Boat (https://boat.dev/api/v1). Server only: the key never
// reaches the browser. The website only ever touches machines it started itself, which carry the
// label app=tito-studio; every action checks that label first.
import "server-only";
import { HttpError } from "./auth";
import { CONDUCTOR_IMAGE } from "./fleet";
import type { HelperState, MachineState, MatchWanted, RunStatus, RunSummary } from "./types";

const BASE = "https://boat.dev/api/v1";
export const APP_LABEL = "tito-studio";
export const STATUS_PATH = "/home/user/studio/status.json";
export const LOG_PATH = "/home/user/studio/run.log";
export const JOB_PATH = "/home/user/studio/job.json";
const ID = /^bx_[23456789abcdefghjkmnpqrstuvwxyz]{8}$/;

type Sandbox = {
  id: string;
  name?: string | null;
  state: string;
  error?: string | null;
  labels?: Record<string, string>;
  type?: string;
  createdAt: string;
  archiveAfter?: string | null;
  cost?: { dollars: number };
  setupStatus?: string | null;
  setupError?: string | null;
};

async function boat(path: string, init?: RequestInit & { okStatuses?: number[] }): Promise<any> {
  const key = process.env.BOAT_API_KEY;
  if (!key) throw new HttpError(503, "Studio is not connected to its build machines yet (no Boat key).");
  const res = await fetch(BASE + path, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok && !(init?.okStatuses || []).includes(res.status)) {
    const code = body?.code || body?.error?.code || res.status;
    console.error("boat", path, res.status, code, body?.message);
    const err = new HttpError(502, `The build machines answered with a problem (${code}).`);
    (err as any).boatStatus = res.status;
    (err as any).boatCode = code;
    throw err;
  }
  return { status: res.status, ...(body || {}) };
}

function machineState(s: string): MachineState {
  if (["ready", "idle", "running"].includes(s)) return "up";
  if (["init", "provisioning", "provisioned", "cloning"].includes(s)) return "starting";
  if (s === "archiving") return "stopping";
  if (s === "archived") return "asleep";
  return "gone";
}

function summary(s: Sandbox): RunSummary {
  return {
    id: s.id,
    name: (s.name || "").replace(/^studio · /, "") || s.id,
    video: s.labels?.video || "",
    by: s.labels?.by || "",
    machine: machineState(s.state),
    rawState: s.state,
    type: s.type || "",
    createdAt: s.createdAt,
    stopsAt: s.archiveAfter || null,
    dollars: s.cost?.dollars ?? null,
  };
}

export async function listRuns(withCost: boolean): Promise<RunSummary[]> {
  const q = new URLSearchParams({ label: `app=${APP_LABEL}`, limit: "100" });
  if (withCost) q.set("include", "cost");
  const r = await boat(`/sandboxes?${q}`);
  return ((r.sandboxes || []) as Sandbox[]).filter((s) => s.labels?.app === APP_LABEL).map(summary);
}

// Fetch one machine and refuse anything that is not a Studio run.
export async function getRun(id: string): Promise<{ sandbox: Sandbox; summary: RunSummary }> {
  if (!ID.test(id)) throw new HttpError(404, "No such run.");
  const r = await boat(`/sandboxes/${id}`, { okStatuses: [404] });
  const s = r.sandbox as Sandbox | undefined;
  if (r.status === 404 || !s || s.labels?.app !== APP_LABEL) throw new HttpError(404, "No such run.");
  return { sandbox: s, summary: summary(s) };
}

export async function readText(id: string, path: string): Promise<string | null> {
  const r = await boat(`/sandboxes/${id}/files?path=${encodeURIComponent(path)}`, { okStatuses: [400, 404, 409, 413] });
  if (r.status !== 200 || typeof r.content !== "string") return null;
  return r.content;
}

// As readText, for a file that will be written again: a machine that does not answer is an error, never "no such file".
export async function readOwn(id: string, path: string): Promise<string | null> {
  const r = await boat(`/sandboxes/${id}/files?path=${encodeURIComponent(path)}`, { okStatuses: [400, 404] });
  if (r.status === 200 && typeof r.content !== "string") throw new HttpError(409, "The machine is not answering. Try again in a moment.");
  return r.status === 200 ? r.content : null;
}

export async function writeText(id: string, path: string, content: string): Promise<void> {
  await boat(`/sandboxes/${id}/files`, { method: "PUT", body: JSON.stringify({ path, content }) });
}

export async function readStatus(id: string): Promise<{ status: RunStatus | null; problem: string | null }> {
  const text = await readText(id, STATUS_PATH);
  if (text == null) return { status: null, problem: null };
  try {
    return { status: JSON.parse(text) as RunStatus, problem: null };
  } catch {
    return { status: null, problem: "The progress report could not be read just now." };
  }
}

// The files a finished run leaves beside its cut, by the name of its video. Read only; null when a file is not there.
export async function readCutFile(id: string, video: string, file: "timeline.json" | "requests.json" | "director-plan.json"): Promise<string | null> {
  if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(video)) return null;
  const folder = `/home/user/tito-project/work/${video}`;
  return readText(id, file === "director-plan.json" ? `${folder}/${file}` : `${folder}/studio/${file}`);
}

// The progress file of a run whose machine is asleep, read from the disk Boat saved, without waking it. null when it
// cannot be told: that is never an error, since the run can still be woken and asked.
export async function readSleepingStatus(id: string): Promise<RunStatus | null> {
  try {
    const signal = AbortSignal.timeout(8000);
    const last = (await boat(`/sandboxes/${id}/snapshots/latest`, { signal })).snapshot?.id;
    if (typeof last !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(last)) return null;
    const body = await boat(`/snapshots/${last}/files?path=${encodeURIComponent("studio/status.json")}`, { signal });
    return typeof body.state === "string" ? (body as RunStatus) : null;
  } catch {
    return null;
  }
}

export async function downloadLink(id: string, path: string): Promise<string | undefined> {
  // Only files the runner put in its output folder may be handed out.
  if (!path.startsWith("/home/user/studio/out/") || path.includes("..")) return undefined;
  const r = await boat(`/sandboxes/${id}/files/download-url`, {
    method: "POST",
    body: JSON.stringify({ path, ttlSeconds: 3600 }),
    okStatuses: [400, 404, 409],
  });
  return r.status === 200 && typeof r.url === "string" ? r.url : undefined;
}

export async function tailLog(id: string): Promise<string> {
  const r = await boat(`/sandboxes/${id}/commands`, {
    method: "POST",
    body: JSON.stringify({ command: `tail -c 30000 ${LOG_PATH} 2>/dev/null || echo "(no log yet)"`, timeoutSeconds: 20 }),
    okStatuses: [409],
  });
  return typeof r.stdout === "string" ? r.stdout : "(the machine is not answering)";
}

export async function createRun(opts: {
  name: string;
  video: string;
  by: string;
  type: string;
  job: object;
  env: Record<string, string>;
  files: { path: string; content: string }[];
  setupScript: string;
  from?: string;
  idempotencyKey: string;
}): Promise<string> {
  const body: Record<string, unknown> = {
    name: `studio · ${opts.name}`.slice(0, 120),
    labels: { app: APP_LABEL, video: opts.video, by: opts.by },
    type: opts.type,
    ttlSeconds: 8 * 3600,
    env: opts.env,
    files: [{ path: "/home/user/studio/job.json", content: JSON.stringify(opts.job, null, 2) }, ...opts.files],
    setupScript: opts.setupScript,
    // The run machine gets none of the Boat account's own logins or secrets (GitHub token, agent
    // sign-ins): only the variables in "env" above.
    noEnv: true,
  };
  if (opts.from) body.from = opts.from;
  const r = await boat("/sandboxes", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Idempotency-Key": opts.idempotencyKey },
  });
  const id = r.sandbox?.id;
  if (!id) throw new HttpError(502, "The build machine did not start.");
  return id as string;
}

// The conductor: a small machine of its own that shares a run's work out to helper machines and
// stops itself when the run ends. It needs a Boat key for that: a separate, limited one when there is
// one in the settings, otherwise this site's own. It keeps no backups, so stopping it erases it.
// A run never depends on it: without one it finishes on its own machine, so a failure is only noted.
export async function startConductor(runId: string): Promise<void> {
  const key = process.env.CONDUCTOR_BOAT_API_KEY || process.env.BOAT_API_KEY;
  if (!key || !ID.test(runId)) return;
  try {
    // A carry-on calls this again: one conductor per run is enough while the first is still on.
    const q = new URLSearchParams({ label: "app=tito-studio-conductor", limit: "100" });
    const have = ((await boat(`/sandboxes?${q}`)).sandboxes || []) as Sandbox[];
    if (have.some((s) => s.labels?.of === runId && !["stopped", "stopping", "deleted", "error"].includes(s.state))) return;
    await boat("/sandboxes", {
      method: "POST",
      body: JSON.stringify({
        name: `studio · helpers of ${runId}`,
        labels: { app: "tito-studio-conductor", of: runId },
        type: "small",
        from: CONDUCTOR_IMAGE,
        ttlSeconds: 9 * 3600,
        env: { RUN_ID: runId, CONDUCTOR_BOAT_API_KEY: key },
        setupScript: "bash /home/user/conductor/conduct.sh",
        noEnv: true,
        snapshots: false,
      }),
      headers: { "Idempotency-Key": `conductor-${runId}-${Math.floor(Date.now() / 60000)}` },
    });
  } catch (e) {
    console.error("conductor", runId, e instanceof Error ? e.message : e);
  }
}

export async function stopRun(id: string): Promise<void> {
  await boat(`/sandboxes/${id}/stop`, { method: "POST", body: "{}", okStatuses: [409] });
}

export async function wakeRun(id: string): Promise<void> {
  await boat(`/sandboxes/${id}/resume`, { method: "POST", body: "{}", okStatuses: [409] });
  // A woken machine is only for watching and downloading: six hours, then it sleeps again.
  await setLife(id, 6 * 3600).catch(() => {});
}

// Set how long from now the machine stays on before Boat puts it to sleep (its files are kept).
export async function setLife(id: string, seconds: number): Promise<void> {
  await boat(`/sandboxes/${id}`, { method: "PATCH", body: JSON.stringify({ ttlSeconds: seconds }), okStatuses: [409] });
}

export async function deleteRun(id: string): Promise<void> {
  // Boat only deletes when this header repeats the machine's id (the header keeps Boat's old brand name).
  await boat(`/sandboxes/${id}`, { method: "DELETE", headers: { "X-Ascii-Confirm-Delete": id } });
}

export const MATCH_WANTED_PATH = "/home/user/studio/match-wanted.json";
const MATCH_IN = "/home/user/studio/in";

export async function readMatchWanted(id: string): Promise<MatchWanted | null> {
  const text = await readText(id, MATCH_WANTED_PATH);
  if (text == null) return null;
  try {
    const j = JSON.parse(text);
    const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : null);
    return {
      url: typeof j.url === "string" ? j.url : null,
      start_second: num(j.start_second),
      end_second: num(j.end_second),
      put_it_in: typeof j.put_it_in === "string" ? j.put_it_in : null,
    };
  } catch {
    return null;
  }
}

// A one-hour link the owner's browser can send a match file to. It only ever points inside the
// runner's "in" folder on that run's machine.
export async function matchUploadLink(id: string, fileName: string): Promise<{ url: string; method: string }> {
  const safe = fileName.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "").slice(-120);
  if (!/\.(mp4|mkv|webm|mov|m4v)$/i.test(safe)) throw new HttpError(400, "The match file must be a video file (mp4, mov, mkv, webm or m4v).");
  const r = await boat(`/sandboxes/${id}/files/upload-url`, {
    method: "POST",
    body: JSON.stringify({ path: `${MATCH_IN}/${safe}`, ttlSeconds: 3600 }),
    okStatuses: [400, 404, 409],
  });
  if (r.status !== 200 || typeof r.url !== "string") throw new HttpError(409, "The machine is not answering. If it is asleep, wake it first.");
  return { url: r.url, method: typeof r.method === "string" ? r.method : "PUT" };
}

export function runCommand(): string {
  return process.env.BOAT_RUN_COMMAND || "bash /home/user/tito-project/studio/runner/start.sh /home/user/studio/job.json";
}

// Start the runner again on the same machine. It skips what is already finished, so this is how
// a run that is waiting (or stopped on a problem) carries on. "changes" are merged into the
// job's options first, for example { retry_match: true }.
// "helpers: false" starts no conductor: for a rebuild that stops at Ready again, which hands nothing out.
export async function continueRun(id: string, changes: Record<string, unknown>, helpers = true): Promise<void> {
  const text = await readText(id, JOB_PATH);
  if (text == null) throw new HttpError(409, "The machine is not answering. If it is asleep, wake it first.");
  const job = JSON.parse(text);
  job.options = { ...(job.options || {}), ...changes };
  if (!("test_render" in changes)) delete job.options.test_render; // an earlier test render is not asked for again
  await writeText(id, JOB_PATH, JSON.stringify(job, null, 2));
  await boat(`/sandboxes/${id}/commands`, { method: "POST", body: JSON.stringify({ command: runCommand(), detached: true }) });
  await setLife(id, 8 * 3600).catch(() => {});
  if (helpers && Array.isArray(job.options.hand_out) && job.options.hand_out.length) await startConductor(id);
}

export async function limits(): Promise<any> {
  return boat("/limits");
}

// Is the match helper on the owner's Mac running? Every half minute it renames one empty Boat
// environment to "studio-match-helper-<seconds since 1970>" (studio/runner/match_helper.sh). Only that
// name is looked at; everything else in Boat's answer is dropped here and never sent on or logged.
// The light goes off when the newest stamp is older than 80 seconds: with the page asking every 15
// seconds that is well inside two minutes, and one late stamp does not make it flicker.
const HELPER_STAMP = /^studio-match-helper-(\d{9,11})$/;
const HELPER_FRESH = 80;

export async function helperState(): Promise<HelperState> {
  try {
    const r = await boat("/environments");
    const stamps = ((r.environments || []) as { name?: string }[]).map((e) => Number(HELPER_STAMP.exec(e.name || "")?.[1] || 0));
    const last = Math.max(0, ...stamps);
    if (!last) return "unknown"; // no helper that leaves stamps has run yet
    return Date.now() / 1000 - last <= HELPER_FRESH ? "on" : "off";
  } catch {
    return "unknown";
  }
}
