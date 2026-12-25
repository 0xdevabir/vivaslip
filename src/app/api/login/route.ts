import { cookies } from "next/headers";
import { z } from "zod";
import { TEACHER_COOKIE, cookieOptions, sameOrigin } from "@/lib/access";
import { createSession, logIn } from "@/lib/accounts";

const input = z.object({ email: z.string().max(500), password: z.string().max(1000) });

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "This page has the wrong address. Open VivaSlip again." }, { status: 403 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Write your email and password." }, { status: 400 });
  const result = await logIn(parsed.data.email, parsed.data.password);
  if (!result.ok) {
    return result.reason === "too_many"
      ? Response.json({ error: "Too many tries for this email. Wait 15 minutes and try again." }, { status: 429 })
      : Response.json({ error: "The email or password is not right." }, { status: 401 });
  }
  const session = createSession(result.teacher.id);
  (await cookies()).set(TEACHER_COOKIE, session.token, cookieOptions(session.expiresAt));
  return Response.json({ ok: true });
}
