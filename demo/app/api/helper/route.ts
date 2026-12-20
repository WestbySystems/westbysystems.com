// The helper light: is the program that fetches matches running on the owner's Mac?
import { requireMember, route } from "@/lib/auth";
import { helperState } from "@/lib/boat";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await requireMember();
  return Response.json({ helper: await helperState() });
});
