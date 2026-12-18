// The short label a run carries for who started it (Boat label "by"): the first name in small
// letters, or the role when there is no usable name. Used by the server and by the pages.
export function byLabel(name: string, role: string): string {
  return (name.split(" ")[0] || role).toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30) || role;
}
