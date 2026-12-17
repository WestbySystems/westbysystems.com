// The technical log of a run, for the owner only.
import { requireAdmin, route } from "@/lib/auth";
import { getRun, tailLog } from "@/lib/boat";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: Request, ctx: Ctx) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const { summary } = await getRun(id);
  if (summary.machine !== "up") return Response.json({ log: "(the machine is asleep; wake it to read the log)" });
  return Response.json({ log: await tailLog(id) });
});
