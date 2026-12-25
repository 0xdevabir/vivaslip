import { sameOrigin, studentFromRequest } from "./access";
import { isGone, type Fail } from "./answers";
import type { Student } from "./student-links";

const NO_STORE = { "Cache-Control": "no-store" };

export function reply(result: { ok: true } | Fail): Response {
  if (result.ok) return Response.json(result, { headers: NO_STORE });
  return Response.json({ code: result.code, error: result.error }, { status: result.status, headers: NO_STORE });
}

/** The same checks for every request from the student's page. */
export function studentOr(request: Request): Student | Response {
  if (!sameOrigin(request)) return reply({ ok: false, status: 403, code: "origin", error: "This page has the wrong address. Open your private link again." });
  const student = studentFromRequest(request);
  if (!student) return reply({ ok: false, status: 401, code: "who", error: "We can't tell who you are any more. Open your private link again." });
  if (student.participant.status === "stopped")
    return reply({ ok: false, status: 410, code: "stopped", error: "You stopped, and your answers were deleted." });
  if (isGone(student.participant))
    return reply({ ok: false, status: 410, code: "gone", error: "Your work has been deleted on the date you were told, so nothing can be added." });
  return student;
}

export const badInput = () => reply({ ok: false, status: 400, code: "input", error: "The page sent something we can't read. Reload it." });
export type IdContext = { params: Promise<{ id: string }> };
