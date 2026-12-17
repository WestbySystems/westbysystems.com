"use client";
import Shell from "@/components/Shell";
import Studio from "@/components/Studio";

export default function Page() {
  return <Shell page="studio">{(me) => <Studio me={me} />}</Shell>;
}
