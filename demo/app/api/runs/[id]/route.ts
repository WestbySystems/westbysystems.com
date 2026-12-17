// One run: where it is, what it is doing, and links to what it made.
import { requireAdmin, requireMember, route } from "@/lib/auth";
import { deleteRun, downloadLink, getRun, readStatus, setLife } from "@/lib/boat";
import type { RunDetail } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: Request, ctx: Ctx) => {
  await requireMember();
  const { id } = await ctx.params;
  const { sandbox, summary } = await getRun(id);
  const detail: RunDetail = {
    ...summary,
    status: null,
    statusProblem: null,
    links: null,
    setupStatus: sandbox.setupStatus ?? null,
    setupError: sandbox.setupError ?? null,
  };
  if (summary.machine === "up") {
    const { status, problem } = await readStatus(id);
    detail.status = status;
    detail.statusProblem = problem;
    // A finished run does not need its machine for long: leave two hours to watch and download,
    // then Boat puts it to sleep (files kept 14 days; "Wake it" brings them back).
    const finished = status?.state === "done" || status?.state === "failed";
    const KEEP = 2 * 3600;
    if (finished && summary.stopsAt && new Date(summary.stopsAt).getTime() - Date.now() > (KEEP + 600) * 1000) {
      await setLife(id, KEEP).catch(() => {});
      detail.stopsAt = new Date(Date.now() + KEEP * 1000).toISOString();
    }
    const out = status?.outputs;
    if (out && (out.draft || out.premiere_zip)) {
      const [draft, premiere] = await Promise.all([
        out.draft ? downloadLink(id, out.draft) : undefined,
        out.premiere_zip ? downloadLink(id, out.premiere_zip) : undefined,
      ]);
      detail.links = { draft, premiere };
    }
  }
  return Response.json({ run: detail });
});

export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  await requireAdmin();
  const { id } = await ctx.params;
  await getRun(id); // refuses anything that is not a Studio run
  await deleteRun(id);
  return Response.json({ ok: true });
});
