import { rawDb } from "@/db/client";

export const dynamic = "force-dynamic";

export function GET() {
  try {
    rawDb().prepare("select 1").get();
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("health: the database did not answer");
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
