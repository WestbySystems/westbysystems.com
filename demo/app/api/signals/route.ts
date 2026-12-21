// What people said about every video so far, one record per video (studio/CONTRACT.md section 11), for the owner only.
import { requireAdmin, route } from "@/lib/auth";
import { allSignals } from "@/lib/signals";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const GET = route(async () => {
  await requireAdmin();
  return Response.json({ videos: await allSignals() }, { headers: { "Cache-Control": "private, no-store" } });
});
