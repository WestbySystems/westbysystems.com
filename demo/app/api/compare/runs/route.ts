// What the "Compare two runs" list needs to know about each run: whether it made a draft that can be watched, and how
// long it is. Asked for only when somebody opens that list. Nothing is woken: a sleeping run's progress file is read
// from its saved disk, and where that cannot be read the answer is "not known".
import { requireMember, route } from "@/lib/auth";
import { listRuns, readSleepingStatus, readStatus } from "@/lib/boat";
import type { DraftInfo } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MOST = 40; // the newest runs; older ones have usually been cleared away

export const GET = route(async () => {
  await requireMember();
  const runs = (await listRuns(false)).filter((r) => r.machine === "up" || r.machine === "asleep");
  runs.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const drafts: Record<string, DraftInfo> = {};
  await Promise.all(
    runs.slice(0, MOST).map(async (r) => {
      const status = r.machine === "up" ? (await readStatus(r.id).catch(() => null))?.status : await readSleepingStatus(r.id);
      drafts[r.id] = { draft: status ? Boolean(status.outputs?.draft) : null, seconds: status?.outputs?.draft_seconds ?? null };
    }),
  );
  return Response.json({ drafts });
});
