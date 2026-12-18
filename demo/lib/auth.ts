// Who is logged in and what they may do. Clerk proves who the person is; these two lists decide
// whether that person is let in at all. A stranger who manages to create a Clerk account still
// gets nothing, because every API route calls requireMember() or requireAdmin() first.
import { currentUser } from "@clerk/nextjs/server";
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

// Wraps a route so a thrown HttpError becomes a tidy JSON answer and nothing internal leaks.
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: "Something went wrong on our side. Try again in a moment." }, { status: 500 });
    }
  };
}
