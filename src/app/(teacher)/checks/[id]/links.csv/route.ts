import { findOwnCheck, teacherFromRequest } from "@/lib/access";
import { csvResponse } from "@/lib/csv";
import { studentLink } from "@/lib/student-links";
import { listStudents } from "@/lib/students";
import { labelWord } from "@/lib/words";

/** The private links of everyone who takes part. Whoever has this file can answer as any of them. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const teacher = teacherFromRequest(request);
  const check = teacher && findOwnCheck(teacher.id, (await params).id);
  if (!check) return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const rows = listStudents(check.id)
    .filter((s) => s.status !== "not_invited" && s.status !== "stopped")
    .map((s) => [s.label, studentLink(s)]);
  return csvResponse(`${check.title} links`, [[labelWord(check), "Private link"], ...rows]);
}
