import { reviewInput, reviewPayload, saveReview } from "@/lib/review";
import { answer, notThere, teacherOr, unreadable } from "@/lib/teacher-api";

type Context = { params: Promise<{ participantId: string }> };

export async function GET(request: Request, { params }: Context) {
  const teacher = teacherOr(request);
  if (teacher instanceof Response) return teacher;
  const student = reviewPayload(teacher.id, (await params).participantId);
  return student ? answer({ student }) : notThere();
}

export async function PUT(request: Request, { params }: Context) {
  const teacher = teacherOr(request);
  if (teacher instanceof Response) return teacher;
  const input = reviewInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return unreadable();
  return saveReview(teacher.id, (await params).participantId, input.data) ? answer({}) : notThere();
}
