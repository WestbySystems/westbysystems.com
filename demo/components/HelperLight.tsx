"use client";
// The light that says whether the match helper is running. It says only that: not that a download will work.
import { useEffect, useState } from "react";
import type { HelperState } from "@/lib/types";
import { api } from "./util";

const SAY: Record<HelperState, string> = {
  on: "Match helper: running. It fetches the match when YouTube refuses the build machine. The light does not promise that the download works.",
  off: "Match helper: not running. If YouTube refuses the build machine, the run waits at the match until the helper is started again on the owner's Mac.",
  unknown: "Match helper: can't tell right now whether it is running.",
};

export default function HelperLight() {
  const [helper, setHelper] = useState<HelperState | null>(null);
  useEffect(() => {
    let live = true;
    const look = () =>
      api<{ helper: HelperState }>("/api/helper")
        .then((r) => live && setHelper(r.helper))
        .catch(() => live && setHelper("unknown"));
    look();
    const t = setInterval(look, 15000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  if (!helper) return null;
  return (
    <p className={`helper ${helper}`} role="status">
      <span className="lamp" aria-hidden="true" />
      {SAY[helper]}
    </p>
  );
}
