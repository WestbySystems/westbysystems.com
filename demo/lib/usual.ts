// What Tito's published videos measure, for the few settings where somebody measured it. Shown as a band
// beside a slider, never used to choose anything. From the written style guide's table of usual ranges
// (pull request 48): three videos, studied with pictures. Leave a setting out rather than guess.
export type Usual = { low: number; high: number; videos: number; what: string };

const share = { low: 0.19, high: 0.25, videos: 3, what: "the minimap's share of the video" };
const longest = { low: 19, high: 23, videos: 3, what: "the longest minimap shot of each video" };

export const USUAL: Record<string, Usual> = {
  "memes.share": { low: 0.04, high: 0.05, videos: 3, what: "memes and outside clips together, counted by eye" },
  "minimap.share": share,
  "minimap.warn_share": share,
  "minimap.longest": longest,
  "minimap.warn_stretch": longest,
};
