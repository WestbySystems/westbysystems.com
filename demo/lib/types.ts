// Shapes shared by the pages and the API routes. The run status shape is the contract with the
// Boat runner: see studio/CONTRACT.md.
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
  ai_saved: { director: boolean; memes: boolean }; // which of the AI's work can be used again without paying
  test_render?: boolean; // this run's machine can render a part of the cut alone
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
  file?: string | null;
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
  setupStatus?: string | null;
  setupError?: string | null;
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
