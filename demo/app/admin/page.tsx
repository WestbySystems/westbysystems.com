"use client";
import Shell from "@/components/Shell";
import Admin from "@/components/Admin";

export default function Page() {
  return (
    <Shell page="admin" adminOnly>
      {(me) => <Admin me={me} />}
    </Shell>
  );
}
