import { openAsBlob } from "node:fs";
import { teacherFromRequest } from "@/lib/access";
import { audioFor } from "@/lib/upload";

const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const no = (status: number, error: string) => Response.json({ error }, { status, headers: PRIVATE });
const MISSING = "There is no such recording.";

export async function GET(request: Request, { params }: { params: Promise<{ answerId: string }> }) {
  const teacher = teacherFromRequest(request);
  if (!teacher) return no(401, "Log in to listen to this recording.");
  const audio = audioFor(teacher.id, (await params).answerId);
  if (!audio.ok) return audio.status === 410 ? no(410, "This recording has been deleted.") : no(404, MISSING);
  let file;
  try {
    file = await openAsBlob(audio.path);
  } catch {
    console.error(`The file of answer ${audio.answer.id} is missing`);
    return no(404, MISSING);
  }
  return new Response(file.stream(), {
    headers: { ...PRIVATE, "Content-Type": audio.answer.mime ?? "application/octet-stream", "Content-Length": String(file.size) },
  });
}
