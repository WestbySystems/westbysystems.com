// Shapes shared by the pages and the API routes. The run status shape is the contract with the
// Boat runner: see studio/CONTRACT.md.

export type Role = "admin" | "member";

export type Me = { email: string; name: string; role: Role; pretend?: boolean };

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
  notices?: { level: "info" | "warn"; text: string }[];
  outputs?: {
    draft?: string | null;
    draft_seconds?: number | null;
    premiere_zip?: string | null;
    premiere_bytes?: number | null;
    report?: string | null;
  };
  cost?: { ai_usd?: number | null };
  when_done?: string | null;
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
  title?: string | null; // the video's name as the run reports it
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
  };
};
