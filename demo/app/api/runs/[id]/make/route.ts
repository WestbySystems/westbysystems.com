// "Make": carry on a run that stopped at Ready, or make a finished run again with changed settings.
// For the person who started the run, or the owner. It never pays an AI: the runner reuses the AI's saved
// work (studio/CONTRACT.md section 2, options.stop_at_ready).
import { HttpError, requireMember, requireOwnRun, route } from "@/lib/auth";
import { continueRun, getRun, readStatus } from "@/lib/boat";
import { checkChanged, type Changed } from "@/lib/settings";
import { testing } from "@/lib/tests";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string }> };

// The browser sends only the settings somebody changed, by their id in the settings list. Each is checked here
// against that list (the same check a new run gets) and again by the runner. Nothing here ever becomes part of
// a command: the values travel inside job.json.
//   not sent: the run keeps the settings it has;  null or {}: back to the usual values.
function changed(v: unknown): Changed | null | undefined {
  if (v === undefined) return undefined;
  const { changed: good, problems } = checkChanged(v);
  if (problems.length) throw new HttpError(400, problems.join(" "));
  return Object.keys(good).length ? good : null;
}

export const POST = route(async (req: Request, ctx: Ctx) => {
  const who = await requireMember();
  const { id } = await ctx.params;
  const { summary } = await getRun(id); // refuses anything that is not a Studio run
  requireOwnRun(who, summary.by);
  if (summary.machine !== "up") throw new HttpError(409, "This run's machine is asleep. Wake it first, then press Make.");
  const { status } = await readStatus(id);
  const atReady = status?.state === "waiting" && Boolean(status.ready);
  if (!atReady && status?.state !== "done") throw new HttpError(409, "This run is not at Ready and has not finished, so there is nothing to make yet.");
  if (testing(status)) throw new HttpError(409, "A test render is being made. Wait until it is finished, then try again.");
  const body = (await req.json().catch(() => ({}))) as { settings?: unknown; stay?: unknown };
  const settings = changed(body.settings);
  // stay: build the cut again with the new settings and stop at Ready again (nothing is rendered).
  const stay = body.stay === true;
  if (settings === undefined && (stay || !atReady)) throw new HttpError(400, "Nothing was changed, so what this run made still stands.");
  // The step list is never taken from the browser: the runner works out what has to be made again.
  // A rebuild that stays at Ready renders nothing, so it gets no conductor machine for helpers.
  await continueRun(id, { stop_at_ready: stay, ...(settings !== undefined ? { settings } : {}), redo_steps: null, retry_match: false }, !stay);
  return Response.json({ ok: true });
});
