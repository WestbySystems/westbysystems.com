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

function link(v: string | undefined): string | null {
  const s = (v || "").trim();
  return /^https?:\/\/\S+$/.test(s) ? s : null;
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
    const [cf, cs, cm, cmt, cst] = [col("folder"), col("script"), col("match"), col("map"), col("status")];
    return rows.slice(1).map((r) => ({
      folder: (r[cf] || "").trim(),
      script: link(r[cs]),
      match: link(r[cm]),
      mapTeams: (r[cmt] || "").trim() || null,
      status: (r[cst] || "").trim() || null,
    }));
  } catch {
    return [];
  }
}

const STANDARD = ["Voiceover", "Camera", "Clips", "Reshoots", "Match"] as const;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.toLowerCase();

async function reportVideo(videoId: string): Promise<{ name: string; folders: FolderReport[]; extra: string[] }> {
  const { title, entries } = await listFolder(videoId);
  const subs = entries.filter((e) => e.kind === "folder");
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
  const extra = subs.filter((s) => !STANDARD.some((n) => same(s.name, n)) && !same(s.name, "Old")).map((s) => s.name);
  return { name: title, folders, extra };
}

export async function checkFolder(folderId: string, pickedVideoId?: string | null): Promise<CheckResult> {
  const root = await listFolder(folderId);
  const subs = root.entries.filter((e) => e.kind === "folder");
  const isVideo = subs.some((s) => same(s.name, "Voiceover") || same(s.name, "Clips") || same(s.name, "Camera"));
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
  const row = rows.find((r) => same(r.folder, name)) || null;
  result.video = {
    id: videoId,
    name,
    folders: report.folders,
    scriptUrl: row?.script || null,
    matchUrl: row?.match || null,
    mapAndTeams: row?.mapTeams || null,
    listStatus: row?.status || null,
  };
  for (const f of report.folders) {
    if (f.level === "error" && f.note) result.problems.push(`${f.name}: ${f.note}`);
    if (f.level === "warn" && f.note) result.warnings.push(`${f.name}: ${f.note}`);
  }
  if (report.extra.length) {
    result.warnings.push(
      `Extra folder${report.extra.length > 1 ? "s" : ""} that will not be used: ${report.extra.slice(0, 5).join(", ")}. Put spare files in "Old".`,
    );
  }
  if (isVideo) result.warnings.push("This link is one video's folder, so the shared Stock folder and the Video list are out of reach. Paste the top folder's link to include them.");
  return result;
}
