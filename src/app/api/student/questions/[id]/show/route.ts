import { settle, showQuestion } from "@/lib/answers";
import { reply, studentOr, type IdContext } from "@/lib/student-api";

export async function POST(request: Request, { params }: IdContext) {
  const student = studentOr(request);
  if (student instanceof Response) return student;
  settle({ participantId: student.participant.id });
  return reply(showQuestion(student, (await params).id));
}
