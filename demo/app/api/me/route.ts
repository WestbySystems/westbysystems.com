import { mayTune, me, route } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const who = await me();
  // "pretend" tells the page that Start plays a fake run (a testing switch in the site settings).
  return Response.json({ me: who ? { ...who, pretend: process.env.STUDIO_REHEARSAL === "1", controls: mayTune(who) } : null });
});
