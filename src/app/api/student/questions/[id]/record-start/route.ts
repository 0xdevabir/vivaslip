import { startRecording } from "@/lib/answers";
import { reply, studentOr, type IdContext } from "@/lib/student-api";

export async function POST(request: Request, { params }: IdContext) {
  const student = studentOr(request);
  if (student instanceof Response) return student;
  return reply(startRecording(student, (await params).id));
}
