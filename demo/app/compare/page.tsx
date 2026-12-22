"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Compare from "@/components/Compare";
import Shell from "@/components/Shell";

function Two() {
  const q = useSearchParams();
  const [a, b] = [q.get("a") || "", q.get("b") || ""];
  return <Compare key={`${a} ${b}`} a={a} b={b} />;
}

export default function Page() {
  return (
    <Shell page="studio">
      {() => (
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <Two />
        </Suspense>
      )}
    </Shell>
  );
}
