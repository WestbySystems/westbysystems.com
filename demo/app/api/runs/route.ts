// The list of runs, and "Start the run".
import { createHash } from "node:crypto";
import { HttpError, mayTune, requireMember, route } from "@/lib/auth";
import { createRun, listRuns, readStatus, runCommand, startConductor } from "@/lib/boat";
import { checkFolder, folderIdFromLink } from "@/lib/drive";
import { FLEET_FALLBACK, FLEET_IMAGE, HAND_OUT } from "@/lib/fleet";
import { imageForFolder, isKnownFolder } from "@/lib/known";
import { byLabel } from "@/lib/names";
import { checkChanged, today } from "@/lib/settings";
import type { StartRequest } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = route(async () => {
  const who = await requireMember();
  const runs = await listRuns(who.role === "admin");
  runs.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  // For machines that are on, ask the run itself how it is doing, so the list can say Running or Finished.
  await Promise.all(
    runs.filter((r) => r.machine === "up").slice(0, 8).map(async (r) => {
      const s = await readStatus(r.id).catch(() => null);
      r.state = s?.status?.state ?? null;
      if (s?.status?.state === "waiting" && s.status.ready) r.ready = true;
      r.title = s?.status?.video?.name ?? null;
      const bill = s?.status?.cost?.ai_usd;
      if (who.role === "admin" && r.state === "done" && s?.status?.video?.id !== "rehearsal" && typeof bill === "number") r.aiDollars = bill;
    }),
  );
  return Response.json({ runs });
});

const url = (v: unknown, hosts: RegExp): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new HttpError(400, "One of the links is not a web address.");
  }
  if (u.protocol !== "https:" || !hosts.test(u.hostname)) throw new HttpError(400, `That link (${u.hostname}) is not one Studio knows how to read.`);
  return u.toString();
};

// Every run asks for the best: the runner's own fallbacks (when these are left empty) are weaker.
const SCRIPT_HOSTS = /(^|\.)xmind\.(ai|com|app|net)$/;
const MATCH_HOSTS = /(^|\.)(youtube\.com|youtu\.be|twitch\.tv)$/;
// How many runs one person may start in 24 hours. Each run costs machine time and AI money.
const RUNS_PER_DAY = { member: 4, admin: 12 };

export const POST = route(async (req: Request) => {
  const who = await requireMember();
  const body = (await req.json().catch(() => ({}))) as Partial<StartRequest>;
  const folderId = folderIdFromLink(String(body.folderUrl || ""));
  if (!folderId) throw new HttpError(400, "The Drive folder link is missing.");

  // The ten controls: only what somebody moved. Every value is checked here against the settings list.
  const { changed, problems } = checkChanged(body.settings);
  if (problems.length) throw new HttpError(400, problems.join(" "));
  if (Object.keys(changed).length && !mayTune(who)) throw new HttpError(403, "Only the owner can change the video style.");

  // Never trust ids from the browser: read the folder again and take them from Google.
  const check = await checkFolder(folderId, body.videoFolderId || null);
  if (!check.video) throw new HttpError(400, "Pick which video to run first.");
  // Rehearsal: the runner plays every step with real progress reports but builds nothing, so any
  // folder will do. It is a switch in the site settings, for testing the page.
  const fake = process.env.STUDIO_REHEARSAL === "1";
  const admin = who.role === "admin";
  const o = (admin && body.options) || {};
  // The owner may start anyway (for trying things out).
  const force = admin && o.startAnyway === true;
  // Refuse what the runner cannot handle, before a machine is started: a folder with no recordings in it.
  const known = isKnownFolder(folderId, check.video.id);
  const folders = check.video.folders || [];
  const empty = folders.some((f) => f.found) && folders.every((f) => !f.count);
  // A folder in one of Tito's older layouts is fine: the runner sets those up itself. Only a folder
  // with nothing in it is refused.
  const nothing = !folders.some((f) => f.count);
  if (!fake && !force && !known && (empty || nothing)) {
    throw new HttpError(400, "The folders are there but they are empty. Add the recordings in Drive, then check again.");
  }

  // The two links pasted into each other's boxes: put them back where they belong.
  const hostOf = (v: unknown) => {
    try {
      return new URL(String(v || "").trim()).hostname;
    } catch {
      return "";
    }
  };
  if (MATCH_HOSTS.test(hostOf(body.scriptUrl)) && (!body.matchUrl || SCRIPT_HOSTS.test(hostOf(body.matchUrl)))) {
    [body.scriptUrl, body.matchUrl] = [body.matchUrl, body.scriptUrl];
  } else if (SCRIPT_HOSTS.test(hostOf(body.matchUrl)) && !body.scriptUrl) {
    [body.scriptUrl, body.matchUrl] = [body.matchUrl, null];
  }
  // Links read from the Drive "Video list" sheet get exactly the same check as links typed on the page.
  const scriptUrl = url(body.scriptUrl, SCRIPT_HOSTS) || url(check.video.scriptUrl, SCRIPT_HOSTS);
  const matchUrl = url(body.matchUrl, MATCH_HOSTS) || url(check.video.matchUrl, MATCH_HOSTS);
  if (!scriptUrl && !check.video.scriptCopy && !fake && !force && !known) throw new HttpError(400, "The script link is missing. Paste the XMind share link.");
  if (!matchUrl && !fake && !force && !known) throw new HttpError(400, "The match link is missing. Paste the link to the match video.");

  let videoId: string | null = null;
  if (typeof o.videoId === "string" && o.videoId.trim()) {
    videoId = o.videoId.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(videoId)) throw new HttpError(400, "The video id may only use small letters, digits and dashes.");
    // The first hand-built Miks video keeps this name; a Studio run must not write over it.
    if (videoId === "prx-miks") throw new HttpError(400, 'The id "prx-miks" is taken by the hand-built video. Pick another, such as prx-miks-demo.');
  }
  const types = ["small", "default", "large"];
  const type = admin && o.machineType && types.includes(o.machineType) ? o.machineType : process.env.BOAT_MACHINE_TYPE || "large";
  const steps = (v: unknown) => (Array.isArray(v) && v.length ? v.map(String).filter((s) => /^[a-z0-9_-]{1,40}$/.test(s)) : null);
  const by = byLabel(who.name, who.role);
  if (!fake) {
    const dayAgo = Date.now() - 24 * 3600 * 1000;
    const mine = (await listRuns(false)).filter((r) => r.by === by && new Date(r.createdAt).getTime() > dayAgo).length;
    const cap = RUNS_PER_DAY[who.role];
    if (mine >= cap) throw new HttpError(429, `You have started ${mine} runs in the last 24 hours, which is the limit (${cap}). Ask the owner if you need more today.`);
  }
  const job = {
    version: 1,
    requested_by: by,
    requested_role: who.role,
    requested_at: new Date().toISOString(),
    ...(videoId ? { video_id: videoId } : {}),
    folder_url: `https://drive.google.com/drive/folders/${folderId}`,
    folder_id: folderId,
    top_folder_id: check.topFolderId,
    video_folder: check.video.name,
    video_folder_id: check.video.id,
    stock_folder_id: check.stockFolderId,
    script_url: scriptUrl,
    match_url: matchUrl,
    map_and_teams: (typeof body.mapAndTeams === "string" && body.mapAndTeams.trim().slice(0, 200)) || check.video.mapAndTeams,
    options: {
      // A moved control wins over the older option for the same thing, and is written there too: a machine
      // image from before the settings list reads only the older one.
      ai: changed["director.on"] ?? o.ai ?? today("director.on"),
      director_model: changed["director.model"] ?? (typeof o.directorModel === "string" && /^[a-z0-9.-]{3,60}$/.test(o.directorModel) ? o.directorModel : today("director.model")),
      preview_height: changed["video.height"] ?? ([360, 540, 720, 1080].includes(Number(o.previewHeight)) ? Number(o.previewHeight) : today("video.height")),
      premiere: o.premiere ?? true,
      only_steps: steps(o.onlySteps),
      redo_steps: steps(o.redoSteps),
      // Several machines: on for every run once the fleet image is in use; only the owner can turn it off.
      hand_out: FLEET_IMAGE && !fake && o.handOut !== false ? HAND_OUT : null,
      // "Stop at Ready so I can tune": the key is there only when the switch is on (CONTRACT.md section 2).
      ...(o.stopAtReady === true ? { stop_at_ready: true } : {}),
      ...(fake ? { rehearsal: true, rehearsal_seconds: 8 } : {}),
      ...("memes.on" in changed ? { memes: changed["memes.on"] } : {}),
      // Absent when nothing was moved, so such a run is exactly the run it always was.
      ...(Object.keys(changed).length ? { settings: changed } : {}),
    },
  };

  const env: Record<string, string> = { STUDIO: "1" };
  if (process.env.ANTHROPIC_API_KEY && job.options.ai && !fake) env.ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  // The meme step looks its pictures up on GIPHY (key set on Vercel 18 December). Without the key the runner skips that step.
  if (process.env.GIPHY_API_KEY && !fake) env.GIPHY_API_KEY = process.env.GIPHY_API_KEY;

  const slug = videoId || check.video.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "video";
  // A double click on Start within the same minute must not start two machines.
  const minute = Math.floor(Date.now() / 60000);
  const idempotencyKey = createHash("sha256").update(`${who.email}|${check.video.id}|${minute}`).digest("hex");
  const base = process.env.BOAT_SNAPSHOT || "tito-studio";
  const warm = fake ? null : imageForFolder(folderId, check.video.id);
  const make = (from: string, key = idempotencyKey) =>
    createRun({
      name: check.video!.name,
      video: slug,
      by,
      type: fake ? "default" : type,
      job,
      env,
      files: [],
      setupScript: runCommand(),
      from,
      idempotencyKey: key,
    });
  // Try the images in order: the fleet image, then the folder's own ready-filled image, then the plain one.
  const images = [...new Set([fake ? null : FLEET_IMAGE, fake ? null : FLEET_FALLBACK, warm, base].filter((x): x is string => Boolean(x)))];
  let id = "";
  let last: unknown = null;
  for (const [n, image] of images.entries()) {
    try {
      id = await make(image, n ? `${idempotencyKey}-${n}` : idempotencyKey);
      break;
    } catch (e) {
      last = e;
    }
  }
  if (!id) throw last;
  if (job.options.hand_out) await startConductor(id);
  return Response.json({ id });
});
