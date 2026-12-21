"use client";
// The frame around every page: the name, the tabs (owner only), the account button, and the guest-list check.
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { SignOutButton, UserButton } from "@clerk/nextjs";
import type { Me } from "@/lib/types";
import { api } from "./util";

export default function Shell({
  page,
  adminOnly,
  children,
}: {
  page: "studio" | "admin";
  adminOnly?: boolean;
  children: (me: Me) => ReactNode;
}) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    api<{ me: Me | null }>("/api/me")
      .then((r) => setMe(r.me))
      .catch((e) => setProblem(String(e.message || e)));
  }, []);

  const owner = me?.role === "admin";
  return (
    <>
      <header className="top">
        <Link href="/" className="brand">
          <span className="dot" /> Studio
        </Link>
        {/* One tab is no choice: the tabs show only for the owner, who has two. */}
        <nav aria-label="Areas">
          {owner && (
            <>
              <Link href="/" className={page === "studio" ? "on" : ""}>
                Videos
              </Link>
              <Link href="/admin" className={page === "admin" ? "on" : ""}>
                Control panel
              </Link>
            </>
          )}
        </nav>
        <div className="who">
          <UserButton />
        </div>
      </header>
      <main className="page">
        {problem && <div className="card bad">{problem}</div>}
        {me === undefined && !problem && <p className="muted">Loading…</p>}
        {me === null && (
          <div className="gate">
            <span className="brand big">
              <span className="dot" /> Studio
            </span>
            <h1>This login is not on the guest list</h1>
            <p className="muted">
              Studio is private. Ask the owner to add the email address you signed in with, or sign out and use the address that was invited.
            </p>
            <SignOutButton>
              <button className="btn">Sign out</button>
            </SignOutButton>
          </div>
        )}
        {me && adminOnly && !owner && (
          <div className="gate">
            <h1>This page is for the project owner</h1>
            <Link href="/" className="btn">
              Back to your videos
            </Link>
          </div>
        )}
        {me && (!adminOnly || owner) && children(me)}
      </main>
    </>
  );
}
