import { reply, studentOr, type IdContext } from "@/lib/student-api";
import { saveUpload } from "@/lib/upload";

/** The raw file as the body. It is read as a stream, so a large one never sits in memory. */
export async function PUT(request: Request, { params }: IdContext) {
  const student = studentOr(request);
  if (student instanceof Response) return student;
  return reply(await saveUpload(student, (await params).id, request.body));
}
