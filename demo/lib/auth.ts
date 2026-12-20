// Who is logged in and what they may do. Clerk proves who the person is; these two lists decide
// whether that person is let in at all (STUDIO_ADMIN_EMAILS and STUDIO_MEMBER_EMAILS on Vercel; a change there needs a redeploy). Someone on both lists counts as an owner, so to take owner access away remove them from the first list. A stranger who manages to create a Clerk account still
// gets nothing, because every API route calls requireMember() or requireAdmin() first.
import { currentUser } from "@clerk/nextjs/server";
import { byLabel } from "./names";
import type { Me } from "./types";

function list(name: string): string[] {
  return (process.env[name] || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export async function me(): Promise<Me | null> {
  const user = await currentUser();
  if (!user) return null;
  // Only an email address the person has proven they own counts.
  const emails = user.emailAddresses
    .filter((e) => e.verification?.status === "verified")
    .map((e) => e.emailAddress.toLowerCase());
  const admins = list("STUDIO_ADMIN_EMAILS");
  const members = list("STUDIO_MEMBER_EMAILS");
  // No name on the login yet: use the part of the email before the @ ("kai@…" becomes "Kai").
  const local = (emails[0] || "").split("@")[0].replace(/[^a-z]+.*$/i, "");
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || (local ? local[0].toUpperCase() + local.slice(1) : emails[0] || "");
  const adminEmail = emails.find((e) => admins.includes(e));
  if (adminEmail) return { email: adminEmail, name, role: "admin" };
  const memberEmail = emails.find((e) => members.includes(e));
  if (memberEmail) return { email: memberEmail, name, role: "member" };
  return null;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function requireMember(): Promise<Me> {
  const m = await me();
  if (!m) throw new HttpError(403, "This login is not on the guest list for Studio.");
  return m;
}

export async function requireAdmin(): Promise<Me> {
  const m = await requireMember();
  if (m.role !== "admin") throw new HttpError(403, "Only the project owner can do this.");
  return m;
}

// Who may use the ten controls ("Video style"): everyone on the guest list, or with STUDIO_CONTROLS=owner only
// the owner. The page hides them from the others and the server refuses them.
export function mayTune(who: Me): boolean {
  return who.role === "admin" || (process.env.STUDIO_CONTROLS || "everyone").trim().toLowerCase() === "everyone";
}

// A request that changes something must come from one of this site's own pages. The login cookie
// already keeps other websites out in a normal browser; this is the second lock on the same door.
function sameSite(req: unknown): void {
  if (!(req instanceof Request) || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  let from = "";
  try {
    from = origin ? new URL(origin).host : "";
  } catch {
    from = "";
  }
  if (!from || !host || from !== host) throw new HttpError(403, "That request did not come from the Studio pages.");
}

// A member may only act on runs they started; the owner may act on any.
export function requireOwnRun(who: Me, startedBy: string): void {
  if (who.role === "admin") return;
  if (startedBy !== byLabel(who.name, who.role)) throw new HttpError(403, "Only the person who started this run, or the owner, can do that.");
}

// Wraps a route so a thrown HttpError becomes a tidy JSON answer and nothing internal leaks.
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      sameSite(args[0]);
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: "Something went wrong on our side. Try again in a moment." }, { status: 500 });
    }
  };
}
