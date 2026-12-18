// For the owner, when a run is waiting for the match: what the runner needs, and a link to send
// the match file straight from the browser to that run's machine.
import { requireAdmin, route } from "@/lib/auth";
import { getRun, matchUploadLink, readMatchWanted } from "@/lib/boat";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: Request, ctx: Ctx) => {
  await requireAdmin();
  const { id } = await ctx.params;
  await getRun(id); // refuses anything that is not a Studio run
  return Response.json({ wanted: await readMatchWanted(id) });
});

export const POST = route(async (req: Request, ctx: Ctx) => {
  await requireAdmin();
  const { id } = await ctx.params;
  await getRun(id);
  const body = (await req.json().catch(() => ({}))) as { fileName?: string };
  return Response.json(await matchUploadLink(id, String(body.fileName || "")));
});
