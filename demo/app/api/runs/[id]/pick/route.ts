// Which of two test renders made side by side is better (studio/CONTRACT.md section 11): for the person who started
// the run or the owner. It is written down with the run and changes nothing about it.
import { HttpError, requireMember, requireOwnRun, route } from "@/lib/auth";
import { getRun, readStatus } from "@/lib/boat";
import { byLabel } from "@/lib/names";
import { PICKS, runOf, savePick } from "@/lib/signals";
import type { Pick } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string }> };

export const POST = route(async (req: Request, ctx: Ctx) => {
  const who = await requireMember();
  const { id } = await ctx.params;
  const { summary } = await getRun(id); // refuses anything that is not a Studio run
  requireOwnRun(who, summary.by);
  if (summary.machine !== "up") throw new HttpError(409, "This run's machine is asleep. Wake it first, then pick.");
  const body = (await req.json().catch(() => ({}))) as { test?: unknown; pick?: unknown };
  if (!PICKS.includes(body.pick as Pick)) throw new HttpError(400, "Pick one of the two, or no difference.");
  const { status } = await readStatus(id);
  const test = (status?.tests || []).find((t) => t.id === body.test && t.state === "done" && t.against);
  if (!test?.against) throw new HttpError(404, "Those two test renders are not listed on this run any more.");
  // The settings come from the run's own progress file, never from the browser.
  const doc = await savePick(runOf(summary, status), {
    test: test.id, pick: body.pick as Pick, by: byLabel(who.name, who.role), lines: test.lines ?? null,
    settings: test.settings || {}, other: test.against.settings || {},
  });
  return Response.json({ picks: doc.picks, kept: doc.kept });
});
