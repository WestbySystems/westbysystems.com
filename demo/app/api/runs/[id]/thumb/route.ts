// Thumbs up or down on a stretch: a test render, or a part of the finished draft (studio/CONTRACT.md section 11). For
// the person who started the run or the owner. It is written down and changes nothing about the run.
import { HttpError, requireMember, requireOwnRun, route } from "@/lib/auth";
import { getRun, readStatus } from "@/lib/boat";
import { byLabel } from "@/lib/names";
import { runOf, saveThumb } from "@/lib/signals";
import { TEST_LONGEST, thumbKey } from "@/lib/tests";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string }> };

export const POST = route(async (req: Request, ctx: Ctx) => {
  const who = await requireMember();
  const { id } = await ctx.params;
  const { summary } = await getRun(id); // refuses anything that is not a Studio run
  requireOwnRun(who, summary.by);
  if (summary.machine !== "up") throw new HttpError(409, "This run's machine is asleep. Wake it first.");
  const body = (await req.json().catch(() => ({}))) as { test?: unknown; from?: unknown; to?: unknown; good?: unknown };
  const { good } = body;
  if (good !== true && good !== false && good !== null) throw new HttpError(400, "Say whether it is good or not.");
  const { status } = await readStatus(id);
  const by = byLabel(who.name, who.role);

  if (body.test !== undefined) {
    const t = (status?.tests || []).find((x) => x.id === body.test && x.state === "done" && !x.against);
    if (!t || t.from == null || t.to == null) throw new HttpError(404, "That test render is not listed on this run any more.");
    const doc = await saveThumb(runOf(summary, status), {
      key: thumbKey(t.id), of: "test", from: t.from, to: t.to, lines: t.lines ?? null, good, by, settings: t.settings || {},
    });
    return Response.json({ thumbs: doc.thumbs, kept: doc.kept });
  }
  const { from, to } = body;
  const number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (status?.state !== "done" || !status.cut || !status.outputs?.draft) throw new HttpError(409, "There is no finished draft to judge yet.");
  if (!number(from) || !number(to) || from < 0 || to <= from || to > status.cut.seconds + 1 || to - from > TEST_LONGEST + 0.5) {
    throw new HttpError(400, "Pick a part inside the video.");
  }
  const a = Math.round(from);
  const b = Math.round(to);
  const doc = await saveThumb(runOf(summary, status), {
    key: thumbKey(null, a, b, status.finished_at), of: "draft", from: a, to: b, lines: null, good, by, settings: status.cut.settings || {},
  });
  return Response.json({ thumbs: doc.thumbs, kept: doc.kept });
});
