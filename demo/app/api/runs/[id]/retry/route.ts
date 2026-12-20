// Carry on a run that is waiting or stopped on a problem (owner only). Finished steps are skipped.
import { HttpError, requireAdmin, route } from "@/lib/auth";
import { continueRun, getRun, readStatus } from "@/lib/boat";
import { testing } from "@/lib/tests";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
type Ctx = { params: Promise<{ id: string }> };

export const POST = route(async (req: Request, ctx: Ctx) => {
  await requireAdmin();
  const { id } = await ctx.params;
  await getRun(id); // refuses anything that is not a Studio run
  if (testing((await readStatus(id)).status)) throw new HttpError(409, "A test render is being made. Wait until it is finished, then try again.");
  const body = (await req.json().catch(() => ({}))) as { retryMatch?: boolean; redoSteps?: string[] };
  const redo = Array.isArray(body.redoSteps) ? body.redoSteps.map(String).filter((s) => /^[a-z0-9_-]{1,40}$/.test(s)) : [];
  await continueRun(id, { retry_match: Boolean(body.retryMatch), redo_steps: redo.length ? redo : null });
  return Response.json({ ok: true });
});
