// The system map (how every part of the pipeline fits together), for the owner only.
// The page is made by dashboard/build.py in the private project. Because this website's code is
// public, the map is never part of it: it is kept in a private file store (Vercel Blob, private
// access) and only ever handed to a signed-in owner through this route.
import { get, put } from "@vercel/blob";
import { HttpError, requireAdmin, route } from "@/lib/auth";

export const dynamic = "force-dynamic";

const MAP = "admin/system-map.html"; // one fixed file; nothing in a request can point elsewhere
const MAX_BYTES = 5 * 1024 * 1024;

const page = (body: string) =>
  `<!doctype html><meta charset=utf-8><title>System map</title><body style="font:16px system-ui;background:#0d0f13;color:#e9edf3;padding:40px"><h1>System map</h1>${body}<p><a style="color:#ff7a85" href="/admin">Back to the control panel</a></p>`;

export const GET = route(async () => {
  await requireAdmin();
  let html: string | null = null;
  try {
    const found = await get(MAP, { access: "private" });
    if (found && found.statusCode === 200 && found.stream) html = await new Response(found.stream).text();
  } catch (e) {
    console.error("system map", e);
  }
  const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
  if (!html) return new Response(page("<p>The system map has not been uploaded to this site yet. Upload it from the control panel.</p>"), { headers });
  // The offline map links to its sibling pages; here both live at the control panel.
  html = html.replaceAll('href="index.html"', 'href="/admin"').replaceAll('href="control-panel.html', 'href="/admin');
  return new Response(html, { headers });
});

// The owner uploads a fresh copy of the map (the system-map.html file that dashboard/build.py makes).
export const POST = route(async (req: Request) => {
  await requireAdmin();
  // A browser only sends this content type across sites after asking first, so another website
  // cannot make a signed-in owner's browser upload something.
  if (!(req.headers.get("content-type") || "").startsWith("text/html")) throw new HttpError(400, "Send the system map as an HTML file.");
  const html = await req.text();
  if (!html.trim()) throw new HttpError(400, "That file is empty.");
  if (Buffer.byteLength(html) > MAX_BYTES) throw new HttpError(400, "That file is too big to be the system map.");
  if (!/^\s*<!doctype html/i.test(html)) throw new HttpError(400, "That does not look like the system map page (system-map.html).");
  await put(MAP, html, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "text/html; charset=utf-8" });
  return Response.json({ ok: true, bytes: Buffer.byteLength(html) });
});
