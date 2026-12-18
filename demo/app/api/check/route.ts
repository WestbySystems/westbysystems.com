// "Check my folder": reads the names in the pasted Drive folder and says what is there.
import { HttpError, requireMember, route } from "@/lib/auth";
import { checkFolder, folderIdFromLink } from "@/lib/drive";
import { isKnownFolder } from "@/lib/known";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const POST = route(async (req: Request) => {
  await requireMember();
  const body = (await req.json().catch(() => ({}))) as { link?: string; videoId?: string };
  const id = folderIdFromLink(String(body.link || ""));
  if (!id) throw new HttpError(400, "Paste the link to the Google Drive folder (it contains drive.google.com/drive/folders/...).");
  const result = await checkFolder(id, typeof body.videoId === "string" ? body.videoId : null);
  result.known = isKnownFolder(result.folderId, result.video?.id);
  return Response.json({ result });
});
