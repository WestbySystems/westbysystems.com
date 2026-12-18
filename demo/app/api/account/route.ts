// Boat plan and money, for the owner only.
import { FLEET_IMAGE } from "@/lib/fleet";
import { requireAdmin, route } from "@/lib/auth";
import { limits } from "@/lib/boat";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await requireAdmin();
  const l = await limits();
  return Response.json({
    account: {
      hoursLeft: l.planIncluded?.vmHoursRemaining ?? null,
      hoursIncluded: l.planIncluded?.vmHours ?? null,
      periodEnd: l.planIncluded?.periodEnd ?? null,
      running: l.activeSandboxes ?? null,
      walletDollars: l.wallet?.balanceDollars ?? null,
      planDollars: l.sandboxPlanDollars ?? null,
      settings: {
        snapshot: FLEET_IMAGE || process.env.BOAT_SNAPSHOT || "tito-studio",
        machineType: process.env.BOAT_MACHINE_TYPE || "large",
        aiKey: Boolean(process.env.ANTHROPIC_API_KEY),
        giphyKey: Boolean(process.env.GIPHY_API_KEY),
        pretend: process.env.STUDIO_REHEARSAL === "1",
      },
    },
  });
});
