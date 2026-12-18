// Small helpers shared by the pages.

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) throw new Error(body?.error || `Something went wrong (${res.status}).`);
  return body as T;
}

export function ago(iso?: string | null): string {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

export function span(seconds?: number | null): string {
  if (seconds == null || !isFinite(seconds)) return "";
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return "under a minute";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}

export function between(a?: string | null, b?: string | null): string {
  if (!a) return "";
  const end = b ? new Date(b).getTime() : Date.now();
  return span((end - new Date(a).getTime()) / 1000);
}

export function size(bytes?: number | null): string {
  if (!bytes) return "";
  if (bytes > 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes > 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

export function clock(iso?: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// A Drive folder typed all in small letters ("prx miks") reads better with capitals ("PRX Miks").
// Names that already have a capital are left exactly as they are.
export function nice(name?: string | null): string {
  const s = String(name || "");
  if (!s || s !== s.toLowerCase()) return s;
  return s.replace(/[a-z][a-z0-9']*/g, (w) => (w === "vs" ? w : w.length <= 4 && !/[aeiouy]/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));
}

// The runner writes "1 clip name(s) ... have"; say it properly.
export function tidy(text: string): string {
  return text
    .replace(/\b1 (\w+ )?name\(s\)([^.]*?) have\b/, "1 $1name$2 has")
    .replace(/\b1 (\w+)\(s\)/g, "1 $1")
    .replace(/(\w+)\(s\)/g, "$1s")
    .replace(/\bThose lines will\b/, /^1 /.test(text) ? "That line will" : "Those lines will");
}
