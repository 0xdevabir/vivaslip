import { commitAnswer, commitInput } from "@/lib/answers";
import { badInput, reply, studentOr, type IdContext } from "@/lib/student-api";

export async function POST(request: Request, { params }: IdContext) {
  const student = studentOr(request);
  if (student instanceof Response) return student;
  const input = commitInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return badInput();
  return reply(commitAnswer(student, (await params).id, input.data));
}
