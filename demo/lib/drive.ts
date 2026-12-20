// Reads the names in a Google Drive folder that is shared as "anyone with the link can view".
// No Google login and no key: it reads the same public listing page a browser would. It only
// ever asks Google for a folder id taken from the pasted link, never for anything else.
import "server-only";
import { HttpError } from "./auth";
import type { CheckResult, FolderReport } from "./types";

export type Entry = { id: string; name: string; kind: "folder" | "sheet" | "file" };

const ID = /^[A-Za-z0-9_-]{10,80}$/;

export function folderIdFromLink(link: string): string | null {
  const text = link.trim();
  let m = text.match(/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|embeddedfolderview\?id=|open\?id=)([A-Za-z0-9_-]{10,80})/);
  if (m) return m[1];
  m = text.match(/^[A-Za-z0-9_-]{25,80}$/);
  return m ? m[0] : null;
}

function unescapeHtml(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export async function listFolder(id: string): Promise<{ title: string; entries: Entry[] }> {
  if (!ID.test(id)) throw new HttpError(400, "That does not look like a Google Drive folder link.");
  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}#list`, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; TitoStudio/1.0)" },
    cache: "no-store",
    redirect: "follow",
  });
  const page = await res.text();
  if (!res.ok || /accounts\.google\.com\/(v3\/)?signin|ServiceLogin/.test(res.url)) {
    throw new HttpError(
      400,
      'Google would not show that folder. Check that it is shared as "Anyone with the link can view".',
    );
  }
  const title = unescapeHtml((page.match(/<title>([^<]*)<\/title>/) || [])[1] || "").trim();
  const entries: Entry[] = [];
  const re = /<div class="flip-entry" id="entry-([^"]+)"[\s\S]*?<a href="([^"]+)"[\s\S]*?<div class="flip-entry-title">([\s\S]*?)<\/div>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(page))) {
    const href = unescapeHtml(m[2]);
    const kind = href.includes("/folders/") ? "folder" : href.includes("/spreadsheets/") ? "sheet" : "file";
    entries.push({ id: m[1], name: unescapeHtml(m[3]).trim(), kind });
  }
  if (!entries.length && !/flip-entries|flip-entry/.test(page) && !title) {
    throw new HttpError(
      400,
      'Google would not show that folder. Check that it is shared as "Anyone with the link can view".',
    );
  }
  return { title, entries };
}

// One row of the "Video list" sheet, by column header.
type ListRow = { folder: string; script: string | null; match: string | null; mapTeams: string | null; status: string | null };

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// The first web address in a cell: a cell may hold a label or a note around the link ("Script: https://...").
function link(v: string | undefined): string | null {
  const m = (v || "").match(/https?:\/\/[^\s"'<>]+/);
  return m ? m[0] : null;
}

// A folder name without its "2026-12 " month and with only letters and digits: "2026-12 TenZ Omen" = "tenzomen".
const bare = (s: string) => s.trim().replace(/^\d{4}-\d{2}\s+/, "").toLowerCase().replace(/[^a-z0-9]/g, "");

// The Video list row for a video folder: the same name; else the same name without the month (or with
// a one-letter slip, such as "TenZ Omena" for "TenZ Omen"); else, when the sheet has links for only
// one video, that one if the sheet is in the video's own folder (it can only be about that video).
function rowFor(rows: ListRow[], name: string, ownFolder: boolean): ListRow | null {
  const withLinks = rows.filter((r) => r.script || r.match);
  const want = bare(name);
  // at most one letter added, left out or changed, in names of five letters or more
  const close = (a: string, b: string) => {
    if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
  };
  return (
    rows.find((r) => same(r.folder, name)) ||
    withLinks.find((r) => bare(r.folder) === want) ||
    withLinks.find((r) => close(bare(r.folder), want)) ||
    (ownFolder && withLinks.length === 1 ? withLinks[0] : null)
  );
}

export async function readVideoList(sheetId: string): Promise<ListRow[]> {
  if (!ID.test(sheetId)) return [];
  try {
    const res = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`, { cache: "no-store" });
    if (!res.ok) return [];
    const rows = parseCsv(await res.text());
    if (!rows.length) return [];
    const head = rows[0].map((h) => h.toLowerCase());
    const col = (word: string) => head.findIndex((h) => h.includes(word));
    const pick = (...words: string[]) => words.map(col).find((i) => i >= 0) ?? -1;
    const [cf, cs, cm, cmt, cst] = [pick("folder", "video", "name"), pick("script", "xmind"), pick("match", "vod", "youtube"), pick("map", "teams"), pick("status")];
    // A link is known by where it goes, whatever column it was put in: XMind is the script, YouTube or Twitch the match.
    const host = (u: string) => {
      try {
        return new URL(u).hostname;
      } catch {
        return "";
      }
    };
    const isScript = (u: string | null) => Boolean(u && /(^|\.)xmind\.(ai|com|app|net)$/.test(host(u)));
    const isMatch = (u: string | null) => Boolean(u && /(^|\.)(youtube\.com|youtu\.be|twitch\.tv)$/.test(host(u)));
    return rows.slice(1).map((r) => {
      const all = r.map((c) => link(c)).filter((u): u is string => Boolean(u));
      const s = link(r[cs]);
      const m = link(r[cm]);
      return {
        folder: (r[cf] || "").trim(),
        // a link Studio cannot read (a Google Doc as the script, say) is left out: the box on the page stays empty to paste into
        script: isScript(s) ? s : all.find(isScript) || null,
        match: isMatch(m) ? m : all.find(isMatch) || null,
        mapTeams: (r[cmt] || "").trim() || null,
        status: (r[cst] || "").trim() || null,
      };
    });
  } catch {
    return [];
  }
}

const STANDARD = ["Voiceover", "Camera", "Clips", "Reshoots", "Match"] as const;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.toLowerCase();

// Tito's older layout, the way every folder before the standard one was made: the voiceover loose at
// the top, camera takes loose (named by the phone) or in "Green Screens", the clips in one folder per
// part of the script ("Intro", "Round 4-0", "ROUND5-3"), re-shoots in "edit" or "fix". The runner
// reads such a folder itself (pipeline/folder_layout.py); these patterns are the same as its own, so
// the page counts what the run will use.
const AUDIO = /\.(mp3|wav|m4a)$/i;
const VIDEO = /\.(mov|mp4|mxf|mkv|webm|m4v)$/i;
const CLIP_DIR = /^(?:\d+[ _-]*)?(?:intro|outro|round[ _-]*\d+\s*-\s*\d+|clips?)\b/i;
const RESHOOT_DIR = /^(?:fix(?:es)?|edits?|re-?shoots?)(?:\s*\d+)?$/i;
const CAMERA_DIR = /^(?:green\s*screens?|camera(?:\s*takes?)?|takes?)$/i;
const CAMERA_FILE = /^(?:IMG|MVI|DSC|VID|PXL)[_-]?\d|\b(?:camera|green\s*screen|gs|take)\b/i;
const MATCH_FILE = /\b(?:vod|match|game)\b/i;
const NOT_FINAL = /\b(?:trial|test|old|raw|scratch)\b/i;
const stem = (n: string) => n.replace(/\.[^.]+$/, "");

// One video's own folder in the older layout: a recording loose at the top, or a clip, camera or
// re-shoot folder named the old way. A top folder holds video folders, Stock and a sheet, never these.
function looksLikeOldVideo(entries: Entry[]): boolean {
  return entries.some((e) =>
    e.kind === "folder" ? CLIP_DIR.test(e.name.trim()) || CAMERA_DIR.test(e.name.trim()) || RESHOOT_DIR.test(e.name.trim())
      : e.kind === "file" && (AUDIO.test(e.name) || VIDEO.test(e.name)),
  );
}

// Every file in a folder and in the folders inside it, two levels down (round folders sometimes hold a sub-folder).
async function filesBelow(id: string, depth = 2): Promise<string[]> {
  const { entries } = await listFolder(id);
  const here = entries.filter((e) => e.kind === "file").map((e) => e.name);
  if (depth <= 1) return here;
  const deeper = await Promise.all(entries.filter((e) => e.kind === "folder" && !same(e.name, "Old")).map((e) => filesBelow(e.id, depth - 1)));
  return here.concat(...deeper);
}

// Folders in a video's folder that a run leaves alone on purpose: Old, and Final, where the editors put the
// finished video.
const setAside = (name: string) => same(name, "Old") || same(name, "Final");

// The same five rows as the standard layout, filled from an older-layout folder.
async function reportOldLayout(entries: Entry[]): Promise<{ folders: FolderReport[]; extra: string[] }> {
  const files = entries.filter((e) => e.kind === "file").map((e) => e.name);
  const subs = entries.filter((e) => e.kind === "folder" && !setAside(e.name));
  const kindOf = (n: string) => (CAMERA_DIR.test(n) ? "camera" : RESHOOT_DIR.test(n) ? "reshoots" : CLIP_DIR.test(n) ? "clips" : null);
  const inside = await Promise.all(subs.map(async (s) => ({ kind: kindOf(s.name.trim()), name: s.name, files: kindOf(s.name.trim()) ? await filesBelow(s.id) : [] })));
  const voice = files.filter((f) => AUDIO.test(f) && !NOT_FINAL.test(stem(f)));
  const loose = files.filter((f) => VIDEO.test(f));
  const camera = loose.filter((f) => CAMERA_FILE.test(stem(f))).concat(...inside.filter((d) => d.kind === "camera").map((d) => d.files.filter((f) => VIDEO.test(f))));
  const match = loose.filter((f) => !CAMERA_FILE.test(stem(f)) && MATCH_FILE.test(stem(f)));
  const clips = loose.filter((f) => !CAMERA_FILE.test(stem(f)) && !MATCH_FILE.test(stem(f))).concat(...inside.filter((d) => d.kind === "clips").map((d) => d.files));
  const reshoots = ([] as string[]).concat(...inside.filter((d) => d.kind === "reshoots").map((d) => d.files));
  const row = (name: string, list: string[], where: string, need: boolean): FolderReport => ({
    name,
    found: list.length > 0,
    count: list.length,
    examples: list.slice(0, 4),
    note: list.length ? `Older layout: ${where}.` : need ? `Nothing found for "${name}" (in the older layout: ${where}).` : null,
    level: list.length || !need ? "ok" : "error",
  });
  return {
    folders: [
      row("Voiceover", voice, "sound files loose in the video's folder", true),
      row("Camera", camera, "camera files loose in the folder, or a Green Screens folder", false),
      row("Clips", clips, "the Intro and Round folders", true),
      row("Reshoots", reshoots, "folders called edit or fix", false),
      row("Match", match, "a Game Vod or Match file", false),
    ],
    extra: inside.filter((d) => !d.kind).map((d) => d.name),
  };
}

// The Markdown copy of the script, if the folder has one at the top: the only .md file there, or the one
// named after the video. The run picks it by the same rule (pipeline/script_markdown.py).
function scriptCopyIn(title: string, entries: Entry[]): string | null {
  const md = entries.filter((e) => e.kind === "file" && /\.(md|markdown)$/i.test(e.name)).map((e) => e.name);
  if (md.length === 1) return md[0];
  const named = md.filter((n) => same(stem(n), title.trim()));
  return named.length === 1 ? named[0] : null;
}

async function reportVideo(videoId: string): Promise<{ name: string; folders: FolderReport[]; extra: string[]; old?: boolean; scriptCopy: string | null }> {
  const { title, entries } = await listFolder(videoId);
  const scriptCopy = scriptCopyIn(title, entries);
  const subs = entries.filter((e) => e.kind === "folder");
  if (!subs.some((s) => STANDARD.some((n) => same(s.name, n))) && looksLikeOldVideo(entries)) {
    return { name: title, old: true, scriptCopy, ...(await reportOldLayout(entries)) };
  }
  const folders = await Promise.all(
    STANDARD.map(async (name): Promise<FolderReport> => {
      const sub = subs.find((s) => same(s.name, name));
      if (!sub) {
        const need = name === "Voiceover" || name === "Clips";
        return {
          name,
          found: false,
          count: 0,
          examples: [],
          note: need ? `There is no "${name}" folder.` : name === "Match" ? "Not needed: the match comes from its link." : "No folder (fine if this video has none).",
          level: need ? "error" : "ok",
        };
      }
      const files = (await listFolder(sub.id)).entries.filter((e) => e.kind !== "folder");
      const names = files.map((f) => f.name);
      let note: string | null = null;
      let level: FolderReport["level"] = "ok";
      if (!files.length) {
        if (name === "Voiceover" || name === "Clips") {
          note = "This folder is empty.";
          level = "error";
        } else note = name === "Match" ? "Empty, which is fine: the match comes from its link." : "Empty (fine if this video has none).";
      } else if (name === "Clips" || name === "Voiceover" || name === "Camera") {
        const copies = names.filter((n) => /\(\d+\)\.[A-Za-z0-9]+$/.test(n));
        if (copies.length) {
          note = `${copies.length} file${copies.length > 1 ? "s have" : " has"} a "(1)"-style name, like ${copies[0]}. Rename so each name is the one the script uses.`;
          level = "warn";
        }
      }
      return { name, found: true, count: files.length, examples: names.slice(0, 4), note, level };
    }),
  );
  const extra = subs.filter((s) => !STANDARD.some((n) => same(s.name, n)) && !setAside(s.name)).map((s) => s.name);
  return { name: title, folders, extra, old: false, scriptCopy };
}

export async function checkFolder(folderId: string, pickedVideoId?: string | null): Promise<CheckResult> {
  const root = await listFolder(folderId);
  const subs = root.entries.filter((e) => e.kind === "folder");
  const isVideo =
    subs.some((s) => same(s.name, "Voiceover") || same(s.name, "Clips") || same(s.name, "Camera")) || looksLikeOldVideo(root.entries);
  const result: CheckResult = {
    kind: isVideo ? "video" : "top",
    folderId,
    folderName: root.title,
    topFolderId: isVideo ? null : folderId,
    stockFolderId: null,
    stockCount: null,
    videos: [],
    video: null,
    problems: [],
    warnings: [],
  };

  let rows: ListRow[] = [];
  let videoId: string | null = isVideo ? folderId : null;
  // A video's own folder may hold its own Video list sheet (with its script and match links).
  const ownSheet = isVideo ? root.entries.find((e) => e.kind === "sheet" && /video|list|link/i.test(e.name)) || root.entries.find((e) => e.kind === "sheet") : null;
  if (ownSheet) rows = await readVideoList(ownSheet.id);
  if (!isVideo) {
    const stock = subs.find((s) => same(s.name, "Stock"));
    const sheet = root.entries.find((e) => e.kind === "sheet" && /video list/i.test(e.name)) || root.entries.find((e) => e.kind === "sheet");
    const [stockList, list] = await Promise.all([stock ? listFolder(stock.id) : null, sheet ? readVideoList(sheet.id) : []]);
    rows = list;
    if (stock && stockList) {
      result.stockFolderId = stock.id;
      result.stockCount = stockList.entries.length;
    }
    const videos = subs.filter((s) => !same(s.name, "Stock") && !same(s.name, "Old"));
    result.videos = videos.map((v) => ({
      id: v.id,
      name: v.name,
      status: rows.find((r) => same(r.folder, v.name))?.status || null,
    }));
    if (!videos.length) {
      result.problems.push("This folder has no video folders in it yet.");
      return result;
    }
    if (pickedVideoId && videos.some((v) => v.id === pickedVideoId)) videoId = pickedVideoId;
    else if (videos.length === 1) videoId = videos[0].id;
    if (!sheet) result.warnings.push('There is no "Video list" sheet, so paste the script and match links below.');
  }
  if (!videoId) return result; // several videos: the page asks which one

  const report = await reportVideo(videoId);
  const name = isVideo ? root.title : result.videos.find((v) => v.id === videoId)?.name || report.name;
  const row = rowFor(rows, name, isVideo);
  result.video = {
    id: videoId,
    name,
    folders: report.folders,
    scriptUrl: row?.script || null,
    scriptCopy: report.scriptCopy,
    matchUrl: row?.match || null,
    mapAndTeams: row?.mapTeams || null,
    listStatus: row?.status || null,
  };
  for (const f of report.folders) {
    if (f.level === "error" && f.note) result.problems.push(`${f.name}: ${f.note}`);
    if (f.level === "warn" && f.note) result.warnings.push(`${f.name}: ${f.note}`);
  }
  if (report.old) {
    result.warnings.push(
      "This folder is in the older layout (recordings loose at the top, clips in Intro and Round folders). That is fine: the run sorts it out itself, as counted above.",
    );
  }
  if (report.extra.length) {
    result.warnings.push(
      `Extra folder${report.extra.length > 1 ? "s" : ""} that will not be used: ${report.extra.slice(0, 5).join(", ")}. Put spare files in "Old".`,
    );
  }
  if (isVideo)
    result.warnings.push(
      ownSheet
        ? "This link is one video's folder, so the shared Stock folder is out of reach (the links come from the sheet in this folder). Paste the top folder's link to include Stock."
        : "This link is one video's folder, so the shared Stock folder and the Video list are out of reach. Paste the top folder's link to include them.",
    );
  return result;
}
