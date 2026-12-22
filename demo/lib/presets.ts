// The positions of each video-style slider. A position is only a handful of real settings from the settings
// list: moving a slider writes those settings into the same "changed" list the page already sends, so the
// pipeline sees nothing new. The "usual" position of every slider is today's values exactly.
import { CONTROLS, refuse, today, waitsFor, type Changed, type Setting, type Value } from "./settings";

export type Position = { name: string; values: Record<string, Value> };

const BY_ID = new Map(CONTROLS.flatMap((c) => c.settings).map((s) => [s.id, s]));

// One position per choice of a choice setting, named from the list (or a shorter desk name).
function each(id: string, short: Record<string, string> = {}): Position[] {
  const s = BY_ID.get(id);
  return (s?.choices || []).map((c) => ({ name: short[String(c.value)] ?? c.name, values: { [id]: c.value } }));
}

// Written by hand, with values on the Advanced settings sliders' own notches. "More" really means more:
// see each setting's plain text in settings-list.ts.
const RAW: Record<string, Position[]> = {
  memes: [
    { name: "Off", values: { "memes.on": false } },
    { name: "Fewer", values: { "memes.share": 0.04, "memes.gap": 20 } },
    { name: "Usual", values: {} },
    { name: "More", values: { "memes.share": 0.1, "memes.gap": 6 } },
  ],
  minimap: [
    { name: "Auto", values: {} },
    { name: "Less", values: { "minimap.goal": true, "minimap.share": 0.12 } },
    { name: "Like his videos", values: { "minimap.goal": true, "minimap.share": 0.22 } },
    { name: "More", values: { "minimap.goal": true, "minimap.share": 0.35 } },
  ],
  intro: each("intro.level"),
  // a smaller share of the map is a closer zoom
  zoom: [
    { name: "Calm", values: { "zoom.site": 0.8, "zoom.player": 0.65, "zoom.slow_motion": false } },
    { name: "Usual", values: {} },
    { name: "Punchy", values: { "zoom.site": 0.5, "zoom.player": 0.4 } },
  ],
  camera: each("camera.behind", { minimap: "Minimap", colour: "Colour" }),
  // about 1.3 times as long, and 0.75 times as long, on each slider's notches
  pacing: [
    { name: "Slower", values: { "pacing.clip": 4.5, "pacing.clip_shot": 3, "pacing.longest_shot": 10, "pacing.reshoot": 2.5 } },
    { name: "Usual", values: {} },
    { name: "Faster", values: { "pacing.clip": 2.5, "pacing.clip_shot": 2, "pacing.longest_shot": 6, "pacing.reshoot": 1.5 } },
  ],
  text: [
    { name: "Clean", values: { "text.rings": false, "text.stat_cards": false, "text.highlights": false, "text.title_cards": false, "text.end_screen": false, "text.words": false, "text.speech_bubbles": false } },
    { name: "Fewer", values: { "text.title_cards": false, "text.end_screen": false, "text.words": false, "text.speech_bubbles": false } },
    { name: "Usual", values: {} },
  ],
  sound: [
    { name: "Off", values: { "sound.level": false } },
    { name: "On", values: {} },
  ],
  director: [
    { name: "Off", values: { "director.on": false } },
    { name: "On", values: {} },
  ],
  video: each("video.height"),
};

// A value the settings list would refuse is left out rather than sent (a number is first kept inside its range),
// so a change to the list can never make a slider send something the run turns down.
function fit(s: Setting, v: Value): Value | null {
  const x = typeof v === "number" && s.min !== undefined && s.max !== undefined ? Math.min(s.max, Math.max(s.min, v)) : v;
  return refuse(s, x) ? null : x;
}
export const PRESETS: Record<string, Position[]> = Object.fromEntries(
  Object.entries(RAW).map(([control, list]) => [
    control,
    list.map((p) => ({
      name: p.name,
      values: Object.fromEntries(
        Object.entries(p.values).flatMap(([id, v]): [string, Value][] => {
          const s = BY_ID.get(id);
          const x = s ? fit(s, v) : null;
          return x === null ? [] : [[id, x]];
        }),
      ),
    })),
  ]),
);

const same = (a: Value, b: Value) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-9 : a === b);

// Every setting a control's positions can write, without the ones something else on the page decides.
export function touched(control: string, locked?: Record<string, string>): string[] {
  const ids = new Set((PRESETS[control] || []).flatMap((p) => Object.keys(p.values)));
  return [...ids].filter((id) => !locked?.[id]);
}

// The position that is today's values.
export function usualOf(control: string): number {
  const list = PRESETS[control] || [];
  const i = list.findIndex((p) => Object.entries(p.values).every(([id, v]) => same(v, today(id))));
  return Math.max(0, i);
}

// Where the slider stands: the usual position if it matches, else the first position whose settings all match,
// or -1 ("Custom") when somebody set them another way under Advanced settings. A setting a position leaves alone
// has to be at today's value, and one greyed out (waiting for a switch that is off) counts as today's value, as the
// run sees it. The usual position goes first because a lock can make two positions alike.
export function positionOf(control: string, changed: Changed, locked?: Record<string, string>): number {
  const ids = touched(control, locked);
  const list = PRESETS[control] || [];
  const u = usualOf(control);
  if (!list.length || !ids.length) return u;
  const now = (id: string) => (waitsFor(id, changed) ? today(id) : changed[id] ?? today(id));
  const fits = (p: Position) => ids.every((id) => same(now(id), p.values[id] ?? today(id)));
  return fits(list[u]) ? u : list.findIndex(fits);
}

// The positions a slider offers here: all of them, without one whose every setting something else on the page
// decides (it could never be reached). By their place in PRESETS.
export function offered(control: string, locked?: Record<string, string>): number[] {
  const list = PRESETS[control] || [];
  const u = usualOf(control);
  return list.flatMap((p, i) => {
    const ids = Object.keys(p.values);
    return i !== u && ids.length && ids.every((id) => locked?.[id]) ? [] : [i];
  });
}

// Move a slider: every setting its positions touch goes back to today's value, then the chosen position's own
// values are written. A value equal to today's is never stored, and a locked setting is never written or removed.
export function moveTo(control: string, index: number, changed: Changed, locked?: Record<string, string>): Changed {
  const p = (PRESETS[control] || [])[index];
  if (!p) return changed;
  const next = { ...changed };
  for (const id of touched(control, locked)) {
    delete next[id];
    const v = p.values[id];
    if (v !== undefined && !same(v, today(id))) next[id] = v;
  }
  return next;
}
