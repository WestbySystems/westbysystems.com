// Folders the runner has a hand-made mapping for (studio/runner/known.json): they are in an older
// layout, and the runner already knows where their files, script and match are. Kept here as
// fingerprints (SHA-256 of the Drive folder id), so no folder address sits in this public code.
// Add a line here when a folder is added to known.json.
import { createHash } from "node:crypto";

const KNOWN = new Set(["261ab4bffc71fbbba63cdac5a9585dde706d09e735075c6fe286cbaae0ad2288"]);

export function isKnownFolder(...ids: (string | null | undefined)[]): boolean {
  return ids.some((id) => Boolean(id) && KNOWN.has(createHash("sha256").update(String(id)).digest("hex")));
}
