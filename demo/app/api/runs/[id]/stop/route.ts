import { requireMember, route } from "@/lib/auth";
import { getRun, stopRun } from "@/lib/boat";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const POST = route(async (_req: Request, ctx: Ctx) => {
  await requireMember();
  const { id } = await ctx.params;
  await getRun(id); // refuses anything that is not a Studio run
  await stopRun(id);
  return Response.json({ ok: true });
});
