// Two finished runs of one video, set side by side: how their drafts are kept in step, and where they differ.
//
// Two drafts of one video say the same words from the same recordings, but they are not equally long: a replay may
// run longer in one, a line may be cut from the other. So they are matched by what is heard: the script lines both
// have are paired, and inside a line the exact spot in the recording ties a moment of one to the same moment of the
// other. Between two such spots the shorter one waits. Neither draft ever skips or changes speed to keep up.
//
// Everything here is read from the cut each run saved (its timeline.json, requests.json and director-plan.json).
// Nothing is guessed: what a run did not save is left out. Plain functions, no server and no page, so they are tested
// alone (tests/test_compare.py).

export type Cut = {
  duration: number;
  pieces: Piece[];
  overlays?: Overlay[];
  sound_hits?: { line?: number | null; label?: string }[]; // short sounds on his words in the opening
  lines: Line[];
  media_durations?: Record<string, number>;
};
type Piece = {
  rec_in: number;
  dur: number;
  line?: number | null;
  role?: string;
  video?: { file?: string; in?: number; label?: string; crop?: unknown; minimap_full?: unknown; speed?: number; clip?: string } | null;
  audio?: { file?: string; in?: number } | null;
  fg?: { place?: string; height?: number } | null; // the presenter, cut out and laid over the picture
};
type Overlay = { rec_in: number; dur: number; label?: string; kind?: string; by?: string; line?: number | null };
type Line = { id: number; section?: string; text?: string; rec_in?: number | null; rec_out?: number | null };
type Request = { line?: number | null; text?: string; state?: string };
type Plan = { lines?: Record<string, { beats?: { reason?: string }[] }> };
export type Saved = { cut: Cut; requests: Request[] | null; plan: Plan | null };

// A stretch of the shared clock: "long" seconds, in which each draft plays its own [start, seconds]. The one whose
// seconds run out first waits on its last picture.
export type Stretch = { t: number; long: number; a: [number, number]; b: [number, number] };

export type Tag = "shot" | "extra" | "request" | "length" | "line";
export type Side = {
  shows: string[]; // what is on screen under the line, in order
  extras: string[]; // clips, memes and graphics put on top, and sound hits
  why: string | null; // the AI director's own reason, when its choice is what plays
  seconds: number | null; // how long the line and what follows it last; null: the line is not in this draft
};
export type Difference = {
  t: number; // on the shared clock
  long: number;
  section: string;
  words: string;
  tags: Tag[];
  timing: boolean; // the same shots in both, changed at another moment
  a: Side;
  b: Side;
  requests: { words: string; a: string; b: string; better: boolean }[];
};
export type Compared = {
  seconds: number; // of the shared clock
  stretches: Stretch[];
  differences: Difference[];
  sections: { name: string; t: number }[];
  lines: { t: number; words: string; section: string }[]; // for "now playing"
  lineCount: { both: number; onlyA: number; onlyB: number; same: number };
  samePicture: number | null; // share of the time both play in which they show the same picture
  requests: { better: number; worse: number } | null; // null: at least one run has no request list
};

const SLACK = 0.12; // seconds two drafts may be apart before the shorter one is made to wait
const SAME_MOMENT = 0.7; // match moments closer than this count as the same picture
const STEP = 0.1;

const name = (file?: string) => String(file || "").split("/").pop() || "";
const norm = (s?: string) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const r2 = (x: number) => Math.round(x * 100) / 100;
const finite = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

// ---- which line of one is which line of the other --------------------------------------------------------------

const said = (cut: Cut) =>
  (cut.lines || []).filter((l) => finite(l.rec_in)).sort((x, y) => x.rec_in! - y.rec_in! || x.id - y.id);

function alike(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const left = new Map<string, number>();
  for (const w of a) left.set(w, (left.get(w) || 0) + 1);
  let both = 0;
  for (const w of b) {
    const n = left.get(w) || 0;
    if (n > 0) {
      both++;
      left.set(w, n - 1);
    }
  }
  return (2 * both) / (a.length + b.length);
}

// The best pairing that keeps the order. A line whose words were edited a little is still the same line.
export function pairLines(a: Line[], b: Line[]): [Line, Line][] {
  const wa = a.map((l) => norm(l.text));
  const wb = b.map((l) => norm(l.text));
  const ta = wa.map((s) => s.split(" ").filter(Boolean));
  const tb = wb.map((s) => s.split(" ").filter(Boolean));
  const w = b.length + 1;
  const best = new Float64Array((a.length + 1) * w);
  const worth = (i: number, j: number) => {
    if (wa[i] && wa[i] === wb[j]) return 1;
    const s = alike(ta[i], tb[j]);
    return s >= 0.6 ? s * 0.9 : 0;
  };
  const got = new Float64Array(a.length * b.length);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) {
      const v = (got[i * b.length + j] = worth(i, j));
      best[i * w + j] = Math.max(best[(i + 1) * w + j], best[i * w + j + 1], v ? v + best[(i + 1) * w + j + 1] : 0);
    }
  const out: [Line, Line][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const v = got[i * b.length + j];
    if (v && best[i * w + j] === v + best[(i + 1) * w + j + 1]) out.push([a[i++], b[j++]]);
    else if (best[i * w + j] === best[(i + 1) * w + j]) i++;
    else j++;
  }
  return out;
}

// ---- keeping the two in step -----------------------------------------------------------------------------------

type Spot = { a: number; b: number; long: number };

const voice = (p: Piece) => (p.role === "narration" || p.role === "on-camera") && Boolean(p.audio?.file) && finite(p.audio?.in);

function byLine(cut: Cut): Map<number, Piece[]> {
  const out = new Map<number, Piece[]>();
  for (const p of cut.pieces || []) if (p.line != null) out.set(p.line, [...(out.get(p.line) || []), p]);
  return out;
}

// Where both say the same words from the same second of the same recording.
function spots(pairs: [Line, Line][], a: Map<number, Piece[]>, b: Map<number, Piece[]>): Spot[] {
  const out: Spot[] = [];
  for (const [x, y] of pairs) {
    const found: Spot[] = [];
    for (const p of (a.get(x.id) || []).filter(voice))
      for (const q of (b.get(y.id) || []).filter(voice)) {
        if (name(p.audio!.file) !== name(q.audio!.file)) continue;
        const from = Math.max(p.audio!.in!, q.audio!.in!);
        const long = Math.min(p.audio!.in! + p.dur, q.audio!.in! + q.dur) - from;
        if (long > 0.25) found.push({ a: p.rec_in + from - p.audio!.in!, b: q.rec_in + from - q.audio!.in!, long });
      }
    // Another take, or no recording at all: only the start of the line is the same moment.
    out.push(...(found.length ? found.sort((s, t) => s.a - t.a) : [{ a: x.rec_in!, b: y.rec_in!, long: 0 }]));
  }
  return out;
}

export function inStep(all: Spot[], aEnd: number, bEnd: number): Stretch[] {
  const out: Stretch[] = [];
  let t = 0;
  let a = 0; // where each draft has got to
  let b = 0;
  const play = (da: number, db: number) => {
    const long = Math.max(da, db);
    if (long < 0.001) return;
    const last = out[out.length - 1];
    // Both simply carry on: one longer stretch.
    if (last && Math.abs(da - db) < 0.001 && Math.abs(last.a[1] - last.b[1]) < 0.001) {
      last.a[1] += da;
      last.b[1] += db;
      last.long += long;
    } else out.push({ t, long, a: [a, da], b: [b, db] });
    t += long;
    a += da;
    b += db;
  };
  for (const s of all) {
    const late = Math.max(0, a - s.a, b - s.b); // part of it has already been played
    const [sa, sb, long] = [s.a + late, s.b + late, s.long - late];
    if (long < 0 || sa > aEnd || sb > bEnd) continue;
    if (Math.abs(sb - sa - (b - a)) <= SLACK) {
      const on = Math.min(sa + long - a, aEnd - a, bEnd - b);
      if (on > 0) play(on, on);
      continue;
    }
    play(sa - a, sb - b);
    const on = Math.min(long, aEnd - a, bEnd - b);
    if (on > 0) play(on, on);
  }
  play(Math.max(0, aEnd - a), Math.max(0, bEnd - b));
  return out.map((s) => ({ t: r2(s.t), long: r2(s.long), a: [r2(s.a[0]), r2(s.a[1])], b: [r2(s.b[0]), r2(s.b[1])] }));
}

// A second of one draft, on the shared clock.
export function clockOf(stretches: Stretch[], side: "a" | "b", at: number): number {
  for (const s of stretches) if (at < s[side][0] + s[side][1]) return s.t + Math.max(0, at - s[side][0]);
  const last = stretches[stretches.length - 1];
  return last ? last.t + last.long : at;
}

// Where a draft is at a moment of the shared clock, and whether it is waiting for the other there.
export function placeOf(stretches: Stretch[], side: "a" | "b", t: number): { at: number; waiting: boolean; stretch: number } {
  let lo = 0;
  let hi = stretches.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (stretches[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  const s = stretches[lo];
  if (!s) return { at: t, waiting: false, stretch: 0 };
  const into = Math.max(0, t - s.t);
  return { at: s[side][0] + Math.min(into, s[side][1]), waiting: into > s[side][1] + 0.02, stretch: lo };
}

// ---- what is on screen, in words -------------------------------------------------------------------------------

function isMatch(p: Piece, cut: Cut): boolean {
  const file = name(p.video?.file);
  return !p.video?.clip && (file in (cut.media_durations || {}) || /^match\b.*\.\w+$/i.test(file));
}

const NOTHING = "nothing recorded for this line";

function look(p: Piece, cut: Cut): string {
  const v = p.video || {};
  const label = v.label || "";
  if (!v.file || p.role === "placeholder") return NOTHING;
  if (v.clip) return `clip ${v.clip}`;
  if (!isMatch(p, cut)) return /RESHOOT/i.test(label) ? "a re-shoot" : `clip ${name(v.file).replace(/\.\w+$/, "")}`;
  if (v.minimap_full) return "the whole minimap";
  if (v.crop) {
    const site = /site minimap (\w+)/i.exec(label)?.[1];
    if (site) return `the minimap, close on ${site.length === 1 ? site.toUpperCase() : site}`;
    return /minimap/i.test(label) || !/zoom/i.test(label) ? "the minimap, close up" : "the match, zoomed in";
  }
  return /buy overview/i.test(label) ? "the buy screen" : "the match";
}

// The part of the picture that is shown, "width:height:x:y". Two that overlap this much look the same.
function frame(crop: unknown): number[] | null {
  const box = typeof crop === "string" ? crop.split(":").map(Number) : [];
  return box.length === 4 && box.every(Number.isFinite) ? box : null;
}
function framedAlike(p: number[] | null, q: number[] | null): boolean {
  if (!p || !q) return p === q;
  const over = (i: number) => Math.max(0, Math.min(p[i + 2] + p[i], q[i + 2] + q[i]) - Math.max(p[i + 2], q[i + 2]));
  const both = over(0) * over(1);
  return both >= 0.75 * (p[0] * p[1] + q[0] * q[1] - both);
}

const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
const tenths = (s: number) => `${Math.floor(s / 60)}:${(Math.floor((s % 60) * 10) / 10).toFixed(1).padStart(4, "0")}`;

// "fine" also says where in a clip the shot starts, and to a tenth of a second: for two shots that read the same otherwise.
function shot(p: Piece, cut: Cut, fine = false): string {
  const v = p.video || {};
  let s = look(p, cut);
  if (s === NOTHING) return s;
  if (finite(v.in) && v.file && (fine || isMatch(p, cut))) s += `${isMatch(p, cut) ? " at" : " from"} ${fine ? tenths(v.in) : clock(v.in)}`;
  if (finite(v.speed) && v.speed !== 1) s += v.speed === 0 ? ", frozen" : v.speed < 1 ? ", in slow motion" : ", sped up";
  const box = fine ? frame(v.crop) : null;
  if (box) s += `, framed ${box[0]} by ${box[1]}`;
  if (!p.fg && p.role !== "on-camera") return s;
  const where = p.fg?.place === "left" || p.fg?.place === "right" ? ` on the ${p.fg.place}` : "";
  return `on camera${where}${fine && finite(p.fg?.height) ? `, ${Math.round(100 * p.fg!.height!)}% of the height` : ""}, over ${s}`;
}

// "STAT (stand-in look) players left 5 v 4" becomes "stat card: players left 5 v 4".
const KINDS: [RegExp, string][] = [
  [/^STAT\b/, "stat card"], [/^TITLE CARD\b/, "title card"], [/^END SCREEN\b/, "end screen"], [/^SPEECH BUBBLE\b/, "speech bubble"],
  [/^HIGHLIGHT\b/, "highlight"], [/^ABILITY\b/, "ability name"], [/^ARROW\b/, "arrow"], [/^LABELS\b/, "name labels"], [/^NUMBERS\b/, "numbers"],
  [/^INTRO WORDS\b/, "intro words"], [/^INTRO highlight\b/, "intro highlight"], [/^WORDS\b/, "words"], [/^MARK\b/, "mark"],
  [/^MEME WORDS\b/, "meme lettering"], [/^JOLT\b/, "picture jolt"], [/^SOUND\b/, "sound"],
  [/^MEME\b/, "meme"], [/^OUTSIDE CLIP\b/, "found clip"], [/^RESHOOT\b/, "re-shoot"],
];

export function extra(o: Overlay): string {
  const label = String(o.label || "").replace(/\((?:stand-in look|GIPHY|picture behind)\)/g, "").replace(/\s+/g, " ").trim();
  for (const [start, plain] of KINDS)
    if (start.test(label)) {
      const rest = label.replace(start, "").replace(/^[\s:]+/, "");
      return rest ? `${plain}: ${rest}` : plain;
    }
  if (o.kind === "clip") return `clip ${label}`;
  return label || o.kind || "graphic";
}

const isGraphic = (o: Overlay) => o.kind === "graphic";

// ---- the differences --------------------------------------------------------------------------------------------

// What fills the picture at a moment: enough to say whether two drafts show the same thing.
function picture(cut: Cut) {
  const pieces = [...(cut.pieces || [])].sort((x, y) => x.rec_in - y.rec_in);
  const tops = (cut.overlays || []).filter((o) => !isGraphic(o)).sort((x, y) => x.rec_in - y.rec_in);
  let i = 0;
  return (at: number): { is: string; second: number | null; box: number[] | null } => {
    const top = tops.find((o) => o.rec_in <= at && at < o.rec_in + o.dur);
    if (top) return { is: extra(top), second: null, box: null };
    while (i > 0 && pieces[i].rec_in > at) i--;
    while (i < pieces.length - 1 && pieces[i].rec_in + pieces[i].dur <= at) i++;
    const p = pieces[i];
    if (!p) return { is: "", second: null, box: null };
    const v = p.video || {};
    const second = finite(v.in) ? v.in + (at - p.rec_in) * (finite(v.speed) ? v.speed : 1) : null;
    const who = p.fg ? `on camera ${p.fg.place || ""} ${finite(p.fg.height) ? Math.round(20 * p.fg.height) : ""}, ` : "";
    return { is: `${who}${look(p, cut)}`, second, box: frame(v.crop) };
  };
}

const BETTER: Record<string, number> = { "left for the editor": 0, "partly done": 1, done: 2 };

function once(list: string[]): string[] {
  return list.filter((x, i) => i === 0 || x !== list[i - 1]);
}

function side(line: Line | null, saved: Saved, pieces: Map<number, Piece[]>, ends: Map<number, number>, fine = false): Side {
  if (!line) return { shows: [], extras: [], why: null, seconds: null };
  const mine = pieces.get(line.id) || [];
  const directed = mine.some((p) => (p.video?.label || "").includes("[dir:"));
  const beats = directed ? saved.plan?.lines?.[String(line.id)]?.beats || [] : [];
  const why = once(beats.map((x) => String(x.reason || "").trim()).filter(Boolean)).join(" Then: ");
  return {
    shows: once(mine.map((p) => (p.role === "vod-cue" ? "a replay: " : "") + shot(p, saved.cut, fine))),
    extras: [...new Set([...(saved.cut.overlays || []), ...(saved.cut.sound_hits || []).map((h) => ({ rec_in: 0, dur: 0, ...h }))].filter((o) => o.line === line.id).map(extra))],
    why: why ? why.slice(0, 500) : null,
    seconds: r2((ends.get(line.id) ?? line.rec_in!) - line.rec_in!),
  };
}

// Where each line ends: when the next one begins, so that a replay after a line belongs to it.
function lineEnds(lines: Line[], end: number): Map<number, number> {
  return new Map(lines.map((l, i) => [l.id, Math.max(l.rec_in!, lines[i + 1]?.rec_in ?? end)]));
}

export function compareCuts(a: Saved, b: Saved): Compared {
  const [la, lb] = [said(a.cut), said(b.cut)];
  const pairs = pairLines(la, lb);
  const [pa, pb] = [byLine(a.cut), byLine(b.cut)];
  const stretches = inStep(spots(pairs, pa, pb), a.cut.duration, b.cut.duration);
  const seconds = stretches.length ? stretches[stretches.length - 1].t + stretches[stretches.length - 1].long : 0;
  const [ea, eb] = [lineEnds(la, a.cut.duration), lineEnds(lb, b.cut.duration)];

  // One row for each line of either draft, in the order they are heard.
  const mate = new Map(pairs.map(([x, y]) => [x.id, y]));
  const paired = new Set(pairs.map(([, y]) => y.id));
  const rows: { x: Line | null; y: Line | null; t: number; end: number }[] = [
    ...la.map((x) => {
      const y = mate.get(x.id) || null;
      const t = Math.min(clockOf(stretches, "a", x.rec_in!), y ? clockOf(stretches, "b", y.rec_in!) : Infinity);
      const end = Math.max(clockOf(stretches, "a", ea.get(x.id)! - 0.01), y ? clockOf(stretches, "b", eb.get(y.id)! - 0.01) : 0);
      return { x, y, t, end };
    }),
    ...lb.filter((y) => !paired.has(y.id)).map((y) => ({ x: null, y, t: clockOf(stretches, "b", y.rec_in!), end: clockOf(stretches, "b", eb.get(y.id)! - 0.01) })),
  ].sort((p, q) => p.t - q.t || p.end - q.end);

  // The picture, looked at ten times a second wherever both drafts play.
  const other = new Float64Array(rows.length); // seconds in which each row shows two different pictures
  const [seeA, seeB] = [picture(a.cut), picture(b.cut)];
  let looked = 0;
  let same = 0;
  let row = 0;
  for (const s of stretches)
    for (let into = STEP / 2; into < Math.min(s.a[1], s.b[1]); into += STEP) {
      const t = s.t + into;
      while (row < rows.length - 1 && rows[row + 1].t <= t) row++;
      const [p, q] = [seeA(s.a[0] + into), seeB(s.b[0] + into)];
      const alikeNow = p.is === q.is && (p.second == null || q.second == null || Math.abs(p.second - q.second) < SAME_MOMENT) && framedAlike(p.box, q.box);
      looked++;
      if (alikeNow) same++;
      else if (rows[row]) other[row] += STEP;
    }

  // Requests: the same words under the same line.
  const asked = (list: Request[] | null) => {
    const out = new Map<number, Request[]>();
    for (const r of list || []) if (r.line != null) out.set(r.line, [...(out.get(r.line) || []), r]);
    return out;
  };
  const [qa, qb] = [asked(a.requests), asked(b.requests)];
  const both = Boolean(a.requests && b.requests);
  let better = 0;
  let worse = 0;

  const differences: Difference[] = [];
  rows.forEach(({ x, y, t, end }, i) => {
    let [sa, sb] = [side(x, a, pa, ea), side(y, b, pb, eb)];
    const tags: Tag[] = [];
    const requests: Difference["requests"] = [];
    if (!x || !y) tags.push("line");
    else {
      if (other[i] >= 0.5) tags.push("shot");
      if ([...sa.extras].sort().join("|") !== [...sb.extras].sort().join("|")) tags.push("extra");
      if (both) {
        const left = [...(qb.get(y.id) || [])];
        for (const r of qa.get(x.id) || []) {
          const k = left.findIndex((o) => norm(o.text) === norm(r.text));
          if (k < 0) continue;
          const [o] = left.splice(k, 1);
          const [from, to] = [BETTER[r.state || ""], BETTER[o.state || ""]];
          if (from === undefined || to === undefined || from === to) continue;
          if (to > from) better++;
          else worse++;
          requests.push({ words: String(r.text || "").slice(0, 300), a: r.state!, b: o.state!, better: to > from });
        }
        if (requests.length) tags.push("request");
      }
      if (Math.abs(sa.seconds! - sb.seconds!) >= 0.5) tags.push("length");
    }
    let timing = false;
    if (tags.includes("shot") && sa.shows.join("|") === sb.shows.join("|")) {
      [sa, sb] = [side(x, a, pa, ea, true), side(y, b, pb, eb, true)];
      timing = sa.shows.join("|") === sb.shows.join("|");
    }
    if (tags.length) {
      const l = (y || x)!;
      differences.push({ t: r2(t), long: r2(Math.max(0.5, end - t)), section: String(l.section || ""), words: String(l.text || "").slice(0, 400), tags, timing, a: sa, b: sb, requests });
    }
  });

  const sections: Compared["sections"] = [];
  for (const r of rows) {
    const s = String((r.y || r.x)!.section || "").replace(/\s+/g, " ").trim();
    if (s && sections[sections.length - 1]?.name !== s) sections.push({ name: s.slice(0, 120), t: r2(sections.length ? r.t : 0) });
  }
  return {
    seconds: r2(seconds),
    stretches,
    differences,
    sections,
    lines: rows.map((r) => ({ t: r2(r.t), words: String((r.y || r.x)!.text || "").slice(0, 400), section: String((r.y || r.x)!.section || "") })),
    lineCount: { both: pairs.length, onlyA: la.length - pairs.length, onlyB: lb.length - pairs.length, same: rows.length - differences.length },
    samePicture: looked ? same / looked : null,
    requests: both ? { better, worse } : null,
  };
}

// Two drafts that do not tell the same story have nothing to be held against.
export function sameStory(a: Cut, b: Cut): boolean {
  const [la, lb] = [said(a), said(b)];
  const least = Math.min(la.length, lb.length);
  return least > 0 && pairLines(la, lb).length >= 0.4 * least;
}

// A minute or so of the biggest differences, spread over the whole video: [from, to] on the shared clock.
export function highlights(all: Difference[], seconds: number, most = 9): [number, number][] {
  const worth = (d: Difference) =>
    2 * d.requests.filter((r) => r.better).length + (d.tags.includes("extra") ? 2 : 0) + (d.tags.includes("shot") && !d.timing ? 2 : 0) + (d.tags.includes("line") ? 1 : 0);
  const out: [number, number][] = [];
  for (let i = 0; i < most; i++) {
    const [from, to] = [(seconds * i) / most, (seconds * (i + 1)) / most];
    const best = all.filter((d) => d.t >= from && d.t < to && worth(d) > 0).sort((x, y) => worth(y) - worth(x) || x.t - y.t)[0];
    if (best) out.push([best.t, r2(Math.min(best.t + Math.max(3, Math.min(best.long, 8)), seconds))]);
  }
  return joined(out);
}

// Parts that touch or overlap become one, so that playing them never jumps back.
export function joined(parts: [number, number][], gap = 1): [number, number][] {
  const out: [number, number][] = [];
  for (const [from, to] of [...parts].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && from <= last[1] + gap) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}
