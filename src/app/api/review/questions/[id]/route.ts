import { scoreInput, setScore } from "@/lib/review";
import { answer, notThere, teacherOr, unreadable } from "@/lib/teacher-api";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const teacher = teacherOr(request);
  if (teacher instanceof Response) return teacher;
  const input = scoreInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return unreadable();
  return setScore(teacher.id, (await params).id, input.data.score) ? answer({}) : notThere();
}
