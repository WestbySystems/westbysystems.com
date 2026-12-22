// Two runs side by side: a link to each draft, how to keep the two in step, and where they differ. It only reads.
// Anybody on the guest list may watch any run here, as on a run's own page; waking a run keeps its own rule.
import { createHash } from "node:crypto";
import { HttpError, requireMember, route } from "@/lib/auth";
import { downloadLink, getRun, readCutFile, readStatus } from "@/lib/boat";
import { compareCuts, sameStory, type Cut, type Saved } from "@/lib/compare";
import { byLabel } from "@/lib/names";
import { compared } from "@/lib/settings";
import type { CompareSide, Comparison, Me } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const parse = <T,>(text: string | null): T | null => {
  try {
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
};

async function look(id: string, who: Me): Promise<{ side: CompareSide; saved: Saved | null }> {
  const { summary } = await getRun(id); // refuses anything that is not a Studio run
  const side: CompareSide = {
    id,
    name: summary.name,
    video: summary.video,
    by: summary.by,
    createdAt: summary.createdAt,
    machine: summary.machine,
    mine: who.role === "admin" || summary.by === byLabel(who.name, who.role),
    draft: null,
    seconds: null,
    numbers: null,
  };
  if (summary.machine !== "up") return { side, saved: null };
  const { status } = await readStatus(id);
  if (!status) return { side, saved: null };
  side.name = status.video?.name || side.name;
  side.state = status.state;
  const out = status.outputs;
  if (!out?.draft) return { side, saved: null };
  const video = status.video?.id || "";
  const [draft, cutText, requestText, planText] = await Promise.all([
    downloadLink(id, out.draft),
    readCutFile(id, video, "timeline.json"),
    readCutFile(id, video, "requests.json"),
    readCutFile(id, video, "director-plan.json"),
  ]);
  side.draft = draft ?? null;
  side.seconds = out.draft_seconds ?? null;
  const count = (state: string) => status.requests?.states.find((s) => s.state === state)?.count;
  side.numbers = {
    done: count("done") ?? null,
    partly: count("partly done") ?? null,
    left: count("left for the editor") ?? null,
    minimap: status.cut?.minimap_share ?? null,
    presenter: status.cut?.presenter_share ?? null,
    cutsPerMinute: status.cut?.cuts_per_minute ?? null,
    ai: who.role === "admin" ? (status.cost?.ai_usd ?? null) : null,
  };
  side.settings = status.cut?.settings ?? null;

  const cut = parse<Cut>(cutText);
  if (!cut || !Array.isArray(cut.pieces) || !Array.isArray(cut.lines) || !(cut.duration > 0)) return { side, saved: null };
  // The cut on the machine must be the one this draft shows; a cut built again since would put everything out of step.
  if (side.seconds != null && Math.abs(side.seconds - cut.duration) > 2) return { side, saved: null };
  side.seconds = cut.duration;
  // A request list made from another cut must not be used (CONTRACT.md section 7).
  const asked = parse<{ cut?: { sha256?: string }; requests?: Saved["requests"] }>(requestText);
  const own = asked?.cut?.sha256 === createHash("sha256").update(cutText!).digest("hex");
  return { side, saved: { cut, requests: own && Array.isArray(asked?.requests) ? asked!.requests! : null, plan: parse(planText) } };
}

export const GET = route(async (req: Request) => {
  const who = await requireMember();
  const q = new URL(req.url).searchParams;
  const [a, b] = [q.get("a") || "", q.get("b") || ""];
  if (!a || !b || a === b) throw new HttpError(400, "Pick two different runs to compare.");
  // The older run is always "before", whichever way round the two were asked for.
  const [one, two] = (await Promise.all([look(a, who), look(b, who)])).sort((x, y) => (x.side.createdAt < y.side.createdAt ? -1 : 1));
  const answer: Comparison = { a: one.side, b: two.side, match: null, why: null, settings: null };
  if (!one.side.draft || !two.side.draft) answer.why = "not ready";
  else if (!one.saved || !two.saved) answer.why = one.side.video === two.side.video ? "no cut" : "other story";
  else if (!sameStory(one.saved.cut, two.saved.cut)) answer.why = "other story";
  else answer.match = compareCuts(one.saved, two.saved);
  if (answer.why === "other story") one.side.draft = two.side.draft = null; // nothing to play
  if (answer.match && one.side.settings && two.side.settings) answer.settings = compared(one.side.settings, two.side.settings);
  return Response.json(answer);
});
