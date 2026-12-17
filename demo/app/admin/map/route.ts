// The system map (how every part of the pipeline fits together), for the owner only.
// The page itself is made by dashboard/build.py and copied to admin-pages/ (see studio/README.md).
import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireAdmin, route } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await requireAdmin();
  let html: string;
  try {
    html = await readFile(path.join(process.cwd(), "admin-pages", "system-map.html"), "utf8");
  } catch {
    return new Response(
      "<!doctype html><meta charset=utf-8><title>System map</title><body style=\"font:16px system-ui;background:#0d0f13;color:#e9edf3;padding:40px\"><h1>System map</h1><p>The system map is not loaded on this site yet.</p><p><a style=\"color:#ff7a85\" href=\"/admin\">Back to the control panel</a></p>",
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
  // The offline map links to its sibling pages; here both live at the control panel.
  html = html.replaceAll('href="index.html"', 'href="/admin"').replaceAll('href="control-panel.html', 'href="/admin');
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
});
