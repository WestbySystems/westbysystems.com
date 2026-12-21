// Test renders: one to five minutes of the cut as a file of its own (studio/CONTRACT.md section 10).
// POST asks for one (compare: true makes a second one of the
// same lines with the usual settings beside it), for the person who started the run or the owner. GET ?t=<id> answers with a
// fresh link to a finished one, &side=other to the second. Neither changes the run's draft or package, and no AI is asked.
import { HttpError, requireMember, requireOwnRun, route } from "@/lib/auth";
import { continueRun, downloadLink, getRun, readStatus } from "@/lib/boat";
import { compared } from "@/lib/settings";
import { TEST_HEIGHTS, TEST_LONGEST, TEST_SHORTEST, testing } from "@/lib/tests";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string }> };

export const POST = route(async (req: Request, ctx: Ctx) => {
  const who = await requireMember();
  const { id } = await ctx.params;
  const { summary } = await getRun(id); // refuses anything that is not a Studio run
  requireOwnRun(who, summary.by);
  if (summary.machine !== "up") throw new HttpError(409, "This run's machine is asleep. Wake it first, then render a test.");
  const { status } = await readStatus(id);
  const stands = status?.state === "done" || (status?.state === "waiting" && Boolean(status.ready));
  if (!stands || !status?.cut) throw new HttpError(409, "A test render needs a finished cut. Wait until this run is at Ready or has finished.");
  if (!status.cut.test_render) throw new HttpError(409, "This run was made before test renders existed, so its machine cannot make one.");
  if (testing(status)) throw new HttpError(409, "A test render is already being made. Wait until it is finished.");

  // Three numbers come from the browser. They are checked here, and only ever travel inside job.json.
  const body = (await req.json().catch(() => ({}))) as { from?: unknown; to?: unknown; height?: unknown; compare?: unknown };
  const { from, to } = body;
  const height = body.height ?? 720;
  const number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (!number(from) || !number(to) || from < 0 || to <= from || to > status.cut.seconds + 1) throw new HttpError(400, "Pick a part inside the video.");
  if (to - from > TEST_LONGEST + 0.5) throw new HttpError(400, "A test render can be five minutes long at most.");
  if (to - from < Math.min(TEST_SHORTEST, status.cut.seconds) - 0.5) throw new HttpError(400, "A test render has to be at least one minute long.");
  if (!TEST_HEIGHTS.includes(height as number)) throw new HttpError(400, "That picture size is not one Studio knows.");
  const compare = body.compare === true;
  if (compare && !status.cut.compare) throw new HttpError(409, "This run's machine cannot render two side by side yet.");
  if (compare && !compared(status.cut.settings, {}).length) throw new HttpError(400, "Nothing was changed, so both would look the same.");
  const test = `t${Date.now().toString(36)}`;
  // Nothing about the run is changed with it, and no conductor machine is started.
  await continueRun(id, { test_render: { id: test, from, to, height, ...(compare ? { against: {} } : {}) } }, false);
  return Response.json({ id: test });
});

export const GET = route(async (req: Request, ctx: Ctx) => {
  await requireMember();
  const { id } = await ctx.params;
  await getRun(id);
  const { searchParams } = new URL(req.url);
  const want = searchParams.get("t");
  const { status } = await readStatus(id);
  const one = (status?.tests || []).find((t) => t.id === want && t.state === "done" && t.file);
  const file = searchParams.get("side") === "other" ? one?.against?.file : one?.file;
  const url = file ? await downloadLink(id, file) : undefined;
  if (!url) throw new HttpError(404, "That test render is not reachable right now. If the machine is asleep, wake it first.");
  return Response.json({ url });
});
