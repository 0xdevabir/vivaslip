import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { checks, participants, teachers, type Check, type Participant } from "@/db/schema";
import { appSecret, appUrl } from "./env";

function signature(participantId: string, version: number): string {
  return createHmac("sha256", appSecret()).update(`student:${participantId}:${version}`).digest("base64url");
}

export function studentToken(participant: Pick<Participant, "id" | "tokenVersion">): string {
  return `${participant.id}.${signature(participant.id, participant.tokenVersion)}`;
}

export function studentLink(participant: Pick<Participant, "id" | "tokenVersion">): string {
  return `${appUrl()}/s/${studentToken(participant)}`;
}

export type Student = { check: Check; participant: Participant; teacherName: string };

export function studentFromToken(token: string | undefined): Student | null {
  const [id, given, extra] = (token ?? "").split(".");
  if (!id || !given || extra !== undefined) return null;
  const row = getDb()
    .select({ check: checks, participant: participants, teacherName: teachers.name })
    .from(participants)
    .innerJoin(checks, eq(checks.id, participants.checkId))
    .innerJoin(teachers, eq(teachers.id, checks.teacherId))
    .where(eq(participants.id, id))
    .get();
  // Do the same work for an unknown id.
  const expected = Buffer.from(signature(id, row?.participant.tokenVersion ?? 0));
  const actual = Buffer.from(given);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return row ?? null;
}
