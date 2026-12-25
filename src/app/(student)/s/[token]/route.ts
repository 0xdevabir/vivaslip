import { cookies } from "next/headers";
import { STUDENT_COOKIE, cookieOptions } from "@/lib/access";
import { DAY } from "@/lib/checks";
import { studentFromToken } from "@/lib/student-links";

/** Turns the private link into a cookie, so the token leaves the address bar. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const student = studentFromToken(token);
  const headers = { "Cache-Control": "no-store" };
  if (!student) return new Response(null, { status: 303, headers: { ...headers, Location: "/s?link=wrong" } });
  (await cookies()).set(STUDENT_COOKIE, token, cookieOptions(student.check.closesAt + 180 * DAY));
  return new Response(null, { status: 303, headers: { ...headers, Location: "/s" } });
}
