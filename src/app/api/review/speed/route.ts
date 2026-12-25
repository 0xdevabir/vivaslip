import { saveSpeed, speedInput } from "@/lib/review";
import { answer, teacherOr, unreadable } from "@/lib/teacher-api";

export async function PUT(request: Request) {
  const teacher = teacherOr(request);
  if (teacher instanceof Response) return teacher;
  const input = speedInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return unreadable();
  saveSpeed(teacher.id, input.data.rate);
  return answer({});
}
