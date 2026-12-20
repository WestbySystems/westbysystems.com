// Test renders (CONTRACT.md section 10): their limits, which the page offers and the server checks, and which are
// really under way.
import type { RunStatus, TestRender } from "./types";

export const TEST_SHORTEST = 60;
export const TEST_LONGEST = 300;
export const TEST_HEIGHTS = [360, 540, 720, 1080];

// The test renders of a run. One that says it is running in a progress file that stood still for two minutes was cut
// off with its machine, and is shown so.
export function testsOf(status: RunStatus | null | undefined): TestRender[] {
  const still = Date.now() - new Date(status?.updated_at || 0).getTime() > 120_000;
  return (status?.tests || []).map((t) =>
    still && t.state === "running" ? { ...t, state: "failed" as const, problem: "The machine stopped while this was being rendered. Press Render again to make it." } : t,
  );
}

// The machine does one thing at a time: while this is true nothing else may start.
export function testing(status: RunStatus | null | undefined): boolean {
  return testsOf(status).some((t) => t.state === "running");
}
