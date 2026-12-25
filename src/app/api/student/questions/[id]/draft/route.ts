import { draftInput, saveDraft } from "@/lib/answers";
import { badInput, reply, studentOr, type IdContext } from "@/lib/student-api";

export async function PUT(request: Request, { params }: IdContext) {
  const student = studentOr(request);
  if (student instanceof Response) return student;
  const input = draftInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return badInput();
  return reply(saveDraft(student, (await params).id, input.data.text));
}
