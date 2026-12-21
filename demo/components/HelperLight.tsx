"use client";
// The light that says whether the match helper is running. It says only that: not that a download will work.
import { useEffect, useState } from "react";
import type { HelperState } from "@/lib/types";
import { api } from "./util";

// A short line with a coloured dot; the rest of what it means sits in the line's tooltip.
const SAY: Record<HelperState, [string, string]> = {
  on: ["Match helper is running", "It fetches the match when YouTube refuses the build machine. The light does not promise that the download works."],
  off: ["Match helper is not running", "If YouTube refuses the build machine, the run waits at the match until the helper is started again on the owner's Mac."],
  unknown: ["Can't tell whether the match helper is running", "The page could not ask just now; it asks again every 15 seconds."],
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
    <p className={`helper dotline ${helper}`} role="status" title={SAY[helper][1]}>
      <span className="lamp" aria-hidden="true" />
      <span>
        {SAY[helper][0]}
        {helper === "off" && <span className="why">. {SAY[helper][1]}</span>}
      </span>
    </p>
  );
}
