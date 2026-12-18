// Folders the runner has a hand-made mapping for (studio/runner/known.json): they are in an older
// layout, and the runner already knows where their files, script and match are. Kept here as
// fingerprints (SHA-256 of the Drive folder id), so no folder address sits in this public code.
// Add a line here when a folder is added to known.json.
import { createHash } from "node:crypto";

// The value is a saved machine image that already holds that folder's Drive files, or null. Drive
// limits how often a very large file can be downloaded in a day; starting from an image that already
// has the files avoids that (and saves the download time).
const KNOWN = new Map<string, string | null>([["261ab4bffc71fbbba63cdac5a9585dde706d09e735075c6fe286cbaae0ad2288", "tito-studio-warm"]]);

const print = (id: string | null | undefined) => (id ? createHash("sha256").update(String(id)).digest("hex") : "");

export function isKnownFolder(...ids: (string | null | undefined)[]): boolean {
  return ids.some((id) => KNOWN.has(print(id)));
}

// The saved machine image to start this folder's run from, if it has one of its own.
export function imageForFolder(...ids: (string | null | undefined)[]): string | null {
  for (const id of ids) {
    const image = KNOWN.get(print(id));
    if (image) return image;
  }
  return null;
}
