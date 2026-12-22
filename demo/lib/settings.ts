// The ten controls: how a changed setting is checked, and how it is put into words and sliders.
// The list itself (names, ranges, today's values) comes from the pipeline: see settings-list.ts.
// Used by the server (which checks every value again) and by the page.
import { CONTROLS } from "./settings-list";
import { USUAL, type Usual } from "./usual";

export type Value = boolean | number | string;
export type Setting = {
  id: string;
  name: string;
  plain: string;
  kind: string; // switch, number, choice or colour
  unit?: string; // share (0.075 is shown as 7.5%), seconds, dB, score, moments, lines
  min?: number;
  max?: number;
  default: Value;
  choices?: { value: Value; name: string }[];
  whole?: boolean; // takes whole numbers only
};
export type Control = { number: number; id: string; name: string; settings: Setting[]; notBuilt: string[] };
// Only what somebody moved, by the setting's id. A setting that is not here keeps today's value.
export type Changed = Record<string, Value>;

export { CONTROLS };
const BY_ID = new Map(CONTROLS.flatMap((c) => c.settings).map((s) => [s.id, s]));

// Today's value of a setting, from the list.
export function today(id: string): Value {
  const s = BY_ID.get(id);
  if (!s) throw new Error(`no setting called ${id}`);
  return s.default;
}

// Settings that do nothing while another one is off. The page greys them out and they are not sent.
const NEEDS: Record<string, string[]> = {
  "memes.on": ["director.on"],
  "memes.share": ["memes.on", "director.on"],
  "memes.gap": ["memes.on", "director.on"],
  "memes.picky": ["memes.on", "director.on"],
  "intro.memes": ["director.on"],
  "intro.meme_volume": ["intro.memes", "director.on"],
  "minimap.share": ["minimap.goal"],
  "minimap.when": ["minimap.goal"],
  "minimap.longest": ["minimap.goal"],
  "sound.voice": ["sound.level"],
  "sound.match": ["sound.level"],
  "director.model": ["director.on"],
  "notes.ai_reader": ["director.on"],
};

// The switch that has to be on first, or null when the setting is in use.
export function waitsFor(id: string, changed: Changed): Setting | null {
  for (const need of NEEDS[id] || []) {
    const s = BY_ID.get(need);
    if (s && [false, "off"].includes((changed[need] ?? s.default) as boolean | string)) return s;
  }
  return null;
}

// The changes that count: without the ones that are back at today's value or greyed out.
export function inUse(changed: Changed): Changed {
  return Object.fromEntries(Object.entries(changed).filter(([id, v]) => BY_ID.has(id) && v !== today(id) && !waitsFor(id, changed)));
}

// A value the way a person reads it: 7.5%, 10 seconds, -20 dB, on, Best.
export function say(s: Setting, value: Value): string {
  if (typeof value === "boolean") return value ? "on" : "off";
  if (s.kind === "choice") return s.choices?.find((c) => c.value === value)?.name ?? String(value).slice(0, 40);
  if (typeof value === "number") {
    if (s.unit === "share") return `${+(value * 100).toFixed(2)}%`;
    return `${+value.toFixed(3)}${s.unit && s.unit !== "score" ? ` ${s.unit}` : ""}`;
  }
  return String(value).slice(0, 40);
}

// The settings two cuts differ in, each with its two values in words. Left out: what does not show when the same
// part of both is rendered in one size from the same saved AI plan.
const NOT_SEEN = ["video.height", "director.model"];
export function compared(a: Changed, b: Changed): { name: string; a: string; b: string }[] {
  const [x, y] = [inUse(a), inUse(b)];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])]
    .filter((id) => !NOT_SEEN.includes(id))
    .map((id) => ({ name: BY_ID.get(id)!.name, a: say(BY_ID.get(id)!, x[id] ?? today(id)), b: say(BY_ID.get(id)!, y[id] ?? today(id)) }));
}

// How far one notch of the slider goes.
export function step(s: Setting): number {
  const span = (s.max ?? 1) - (s.min ?? 0);
  if (s.unit === "share") return span <= 0.1 ? 0.005 : 0.01;
  if (s.unit === "score") return 0.05;
  if (s.unit === "seconds") return span <= 1 ? 0.01 : span < 10 ? 0.5 : 1;
  return span >= 200 ? 10 : 1;
}

// What Tito's published videos measure for this setting, where somebody measured it.
export function usual(id: string): Usual | null {
  return USUAL[id] ?? null;
}

// The same rules as the pipeline's own check (pipeline/settings.py): null when the value may be used,
// otherwise why not.
export function refuse(s: Setting, value: unknown): string | null {
  if (s.kind === "switch") return typeof value === "boolean" ? null : "it can only be on or off";
  if (s.kind === "colour") return typeof value === "string" && /^0x[0-9a-fA-F]{6}$/.test(value) ? null : "it has to be a colour";
  if (s.kind === "choice") {
    return s.choices?.some((c) => c.value === value) ? null : `it can only be ${(s.choices || []).map((c) => c.name).join(", ")}`;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) return "it has to be a number";
  if (value < s.min! || value > s.max!) return `it can only go from ${say(s, s.min!)} to ${say(s, s.max!)}`;
  return s.whole && !Number.isInteger(value) ? "it has to be a whole number" : null;
}

// What a browser sent, checked: the values to hand to the run (nothing that is at today's value), and a
// plain sentence for each one that cannot be used.
export function checkChanged(raw: unknown): { changed: Changed; problems: string[] } {
  if (raw === undefined || raw === null) return { changed: {}, problems: [] };
  if (typeof raw !== "object" || Array.isArray(raw)) return { changed: {}, problems: ["The changed settings could not be read."] };
  const good: Changed = {};
  const problems: string[] = [];
  for (const [id, value] of Object.entries(raw)) {
    const s = BY_ID.get(id);
    const why = s ? refuse(s, value) : null;
    if (!s) problems.push("One of the changed settings is not one Studio knows. Reload the page and try again.");
    else if (why) problems.push(`"${s.name}" cannot be set to that: ${why}.`);
    else good[id] = value as Value;
  }
  return { changed: inUse(good), problems };
}
