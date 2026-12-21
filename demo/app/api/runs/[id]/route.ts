// One run: where it is, what it is doing, and links to what it made.
import { requireAdmin, requireMember, route } from "@/lib/auth";
import { deleteRun, downloadLink, getRun, readStatus, setLife } from "@/lib/boat";
import { noteEnd, readSignals, runOf } from "@/lib/signals";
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
    // A finished run keeps its machine on for a day, so the draft stays watchable and a 9 GB download
    // on a slow line is not cut off. Then Boat puts it to sleep (files kept 14 days; "Wake it" brings
    // them back). An idle large machine costs about $0.07 an hour.
    const finished = status?.state === "done" || status?.state === "failed";
    const KEEP = 24 * 3600;
    const until = status?.finished_at ? new Date(status.finished_at).getTime() + KEEP * 1000 : 0;
    const now = Date.now();
    // Move the sleep time to "a day after finishing", whether that is later or earlier than what is set.
    // Once that day has passed (a run that was woken up again), leave the machine's own timer alone.
    if (finished && until > now + 600_000 && summary.stopsAt && Math.abs(new Date(summary.stopsAt).getTime() - until) > 600_000) {
      await setLife(id, Math.round((until - now) / 1000)).catch(() => {});
      detail.stopsAt = new Date(until).toISOString();
    }
    // What people said about it, where there is something to say something about. A finished run's settings are noted
    // here: the machine cannot reach the record, and somebody looks at every run that finishes.
    if (status && (status.state === "done" || status.tests?.some((t) => t.state === "done"))) {
      const run = runOf(summary, status);
      const had = await readSignals(run).catch(() => null); // not readable just now: nothing is shown and nothing written
      const said = had && (await noteEnd(run, status, had).catch(() => had));
      if (said) {
        detail.picks = Object.fromEntries(said.picks.map((p) => [p.test, p.pick]));
        detail.thumbs = Object.fromEntries(said.thumbs.map((t) => [t.key, t.good]));
      }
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
