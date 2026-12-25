import { findOwnCheck, teacherFromRequest } from "@/lib/access";
import { settle } from "@/lib/answers";
import { csvResponse } from "@/lib/csv";
import { resultRows } from "@/lib/results";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const teacher = teacherFromRequest(request);
  const check = teacher && findOwnCheck(teacher.id, (await params).id);
  if (!check) return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  settle({ checkId: check.id });
  return csvResponse(`${check.title} results`, resultRows(check));
}
