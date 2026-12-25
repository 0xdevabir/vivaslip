import type { Teacher } from "@/db/schema";
import { sameOrigin, teacherFromRequest } from "./access";

const headers = { "Cache-Control": "private, no-store" };
export const answer = (body: object, status = 200) => Response.json(status === 200 ? { ok: true, ...body } : body, { status, headers });
export const notThere = () => answer({ code: "missing", error: "This student isn't here any more. Reload the page." }, 404);
export const unreadable = () => answer({ code: "input", error: "The page sent something we can't read. Reload it." }, 400);

export function teacherOr(request: Request): Teacher | Response {
  if (request.method !== "GET" && !sameOrigin(request)) return answer({ code: "origin", error: "This page has the wrong address." }, 403);
  return teacherFromRequest(request) ?? answer({ code: "who", error: "You are logged out. Log in again in another tab, then try again here." }, 401);
}
