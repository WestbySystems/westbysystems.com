// Shapes shared by the pages and the API routes. The run status shape is the contract with the
// Boat runner: see studio/CONTRACT.md.
import type { Compared } from "./compare";
import type { Changed } from "./settings";

export type Role = "admin" | "member";

export type Me = { email: string; name: string; role: Role; pretend?: boolean; controls?: boolean };

export type StepState = "todo" | "running" | "done" | "skipped" | "waiting" | "failed";

export type Step = {
  id: string;
  title: string;
  what?: string;
  state: StepState;
  started_at?: string | null;
  ended_at?: string | null;
  progress?: number | null;
  detail?: string | null;
  problem?: string | null;
};

export type RunStatus = {
  version?: number;
  state: "starting" | "running" | "waiting" | "done" | "failed";
  video?: { id?: string; name?: string };
  started_at?: string | null;
  updated_at?: string | null;
  finished_at?: string | null;
  headline?: string | null;
  progress?: number | null;
  eta_seconds?: number | null;
  steps?: Step[];
  notices?: { level: "info" | "warn"; text: string; lines?: { where: string; words: string }[] }[];
  // What became of the requests Tito wrote for his editors (CONTRACT.md sections 3 and 7). Absent on a run
  // from an older image. Every number comes from the runner: the page adds nothing up.
  requests?: {
    total: number;
    states: { state: string; name: string; count: number }[];
    kinds: { kind: string; name: string; done: number; partly: number; left: number; under_clip: number }[];
    left: { where: string; words: string; why: string; clock?: string | null }[];
    left_more: number;
  } | null;
  outputs?: {
    draft?: string | null;
    draft_seconds?: number | null;
    premiere_zip?: string | null;
    premiere_bytes?: number | null;
    report?: string | null;
  };
  cost?: { ai_usd?: number | null };
  when_done?: string | null;
  // The cut as one bar (CONTRACT.md section 9). Absent until the cut is built, and on runs from an older image.
  cut?: CutView | null;
  // Present only while a run asked to stop at Ready has stopped there (state is "waiting" then too).
  ready?: { at?: string | null } | null;
  // Parts of the cut rendered alone, newest first (CONTRACT.md section 10). Absent when none was asked for.
  tests?: TestRender[] | null;
  // How well the match was read (CONTRACT.md section 8). Absent on runs from an older image.
  report_card?: { name: string; measured: boolean; text: string; source?: string | null; why?: string }[] | null;
};

export type CutView = {
  seconds: number;
  sections: { name: string; at: number; seconds: number }[];
  kinds: string[];
  stripes: [number, number][]; // which of kinds, and for how many tenths of a second, one after the other
  share: Record<string, number>;
  minimap_share: number;
  presenter_share: number;
  longest_minimap: { seconds: number; at: number } | null;
  cuts_per_minute: number | null;
  settings: Record<string, boolean | number | string>; // the changed settings this cut was built with
  ai_saved: { director: boolean; memes: boolean; intro_memes?: string[] }; // which of the AI's work can be used again without paying
  test_render?: boolean; // this run's machine can render a part of the cut alone
  compare?: boolean; // and the same part with other settings beside it
};

export type TestRender = {
  id: string;
  state: "running" | "done" | "failed";
  at?: string | null;
  progress?: number | null;
  detail?: string | null;
  problem?: string | null;
  asked?: { from: number; to: number };
  height?: number;
  settings?: Record<string, boolean | number | string>; // what the cut it shows was built with
  from?: number; // what was really rendered: whole shots
  to?: number;
  seconds?: number;
  lines?: number[] | null; // the first and last script line in it
  file?: string | null;
  // The same script lines of a cut built with other settings ({} = the usual ones), when that was asked for.
  against?: {
    settings: Record<string, boolean | number | string>;
    from?: number;
    to?: number;
    seconds?: number;
    file?: string | null;
    missing?: string[]; // AI work these settings ask for and this run never had: "director", "memes", "intro_memes"
  } | null;
  same?: boolean; // the two look and sound exactly the same in this part
};

// Which of two test renders is better: "this" is the run's own cut, "other" the one it was compared with.
export type Pick = "this" | "other" | "same";
export type Signals = {
  version: number;
  picks: { test: string; pick: Pick; at: string; by: string; lines: number[] | null;
    settings: Record<string, boolean | number | string>; other: Record<string, boolean | number | string> }[];
  // of "test": a test render; of "draft": a stretch of the finished draft. from and to: seconds in the video it was seen in.
  thumbs: { key: string; of: "test" | "draft"; from: number; to: number; lines: number[] | null; good: boolean; at: string; by: string;
    settings: Record<string, boolean | number | string> }[];
  ended: { at: string; settings: Record<string, boolean | number | string> } | null; // what the finished draft was made with
  kept: boolean; // also in the video's own record, which outlives the machine
  tried?: string; // when that was last tried
};

// "up" = the machine is on; "asleep" = stopped by Boat, disk kept; "gone" = error or cancelled.
export type MachineState = "starting" | "up" | "stopping" | "asleep" | "gone";

export type RunSummary = {
  id: string;
  name: string;
  video: string;
  by: string;
  machine: MachineState;
  rawState: string;
  type: string;
  createdAt: string;
  stopsAt: string | null;
  dollars?: number | null;
  state?: RunStatus["state"] | null; // what the run itself reports, for machines that are on
  ready?: boolean; // the run stopped at Ready and waits for "Make"
  title?: string | null; // the video's name as the run reports it
  aiDollars?: number; // owner only: the AI bill of a finished run, for machines that are on
};

export type RunDetail = RunSummary & {
  status: RunStatus | null;
  statusProblem: string | null;
  links: { draft?: string; premiere?: string } | null;
  picks?: Record<string, Pick>; // what was picked of two test renders, by the test render's id
  thumbs?: Record<string, boolean>; // thumbs up (true) or down, by thumbKey()
  setupStatus?: string | null;
  setupError?: string | null;
};

// For the "Compare two runs" list. draft: null means it cannot be told without waking the machine.
export type DraftInfo = { draft: boolean | null; seconds: number | null };

export type CompareSide = {
  id: string;
  name: string;
  video: string;
  by: string;
  createdAt: string;
  machine: MachineState;
  state?: RunStatus["state"];
  mine: boolean; // this person may wake it
  draft: string | null; // a link to the video, good for an hour
  seconds: number | null;
  settings?: Record<string, boolean | number | string> | null;
  // Counted by the runs themselves; null where a run did not count it.
  numbers: {
    done: number | null;
    partly: number | null;
    left: number | null;
    minimap: number | null;
    presenter: number | null;
    cutsPerMinute: number | null;
    ai: number | null; // owner only
  } | null;
};

export type Comparison = {
  a: CompareSide;
  b: CompareSide;
  match: Compared | null;
  // Why there is no match: a draft cannot be played yet, a run did not save its cut (the drafts can still be watched),
  // or the two tell different stories.
  why: "not ready" | "no cut" | "other story" | null;
  settings: { name: string; a: string; b: string }[] | null; // changed settings the two were built with
};

export type FolderReport = {
  name: string; // Voiceover, Camera, Clips, Reshoots, Match
  found: boolean;
  count: number;
  examples: string[];
  note: string | null;
  level: "ok" | "warn" | "error";
};

export type CheckResult = {
  known?: boolean; // an older-layout folder the runner already knows how to read (script and match included)
  kind: "top" | "video";
  folderId: string;
  folderName: string;
  topFolderId: string | null;
  stockFolderId: string | null;
  stockCount: number | null;
  videos: { id: string; name: string; status: string | null }[]; // when kind is "top"
  video: {
    id: string;
    name: string;
    folders: FolderReport[];
    scriptUrl: string | null;
    scriptCopy?: string | null; // a Markdown copy of the script at the top of the folder: used when there is no link
    matchUrl: string | null;
    mapAndTeams: string | null;
    listStatus: string | null;
  } | null;
  problems: string[]; // things that stop a run
  warnings: string[];
};

// What the runner asks for when YouTube would not give it the match (written by the runner).
export type MatchWanted = {
  url: string | null;
  start_second: number | null;
  end_second: number | null;
  put_it_in: string | null;
};

export type StartRequest = {
  folderUrl: string;
  folderId: string;
  topFolderId: string | null;
  stockFolderId: string | null;
  videoFolder: string;
  videoFolderId: string;
  scriptUrl: string | null;
  matchUrl: string | null;
  mapAndTeams: string | null;
  settings?: Changed; // video style: only what was moved away from today's value
  options?: {
    ai?: boolean;
    directorModel?: string | null;
    previewHeight?: number;
    premiere?: boolean;
    onlySteps?: string[] | null;
    redoSteps?: string[] | null;
    machineType?: string;
    videoId?: string | null; // owner only: the name the run's files are kept under
    handOut?: boolean; // owner only: false keeps the whole run on one machine
    startAnyway?: boolean; // owner only: start even though the folder check found problems
    stopAtReady?: boolean; // owner only for now: stop when the cut is built and wait for "Make"
  };
};

// Whether the program on the owner's Mac that fetches matches is running ("unknown": it cannot be told).
export type HelperState = "on" | "off" | "unknown";
