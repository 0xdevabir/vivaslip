import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ownCheck } from "@/lib/access";
import { settle } from "@/lib/answers";
import { readRubric } from "@/lib/checks";
import { medianMarking, reviewCounts, reviewPayload, reviewQueue } from "@/lib/review";
import { Desk } from "./desk";

export const metadata: Metadata = { title: "Review desk" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ student?: string | string[] }> };

export default async function ReviewPage({ params, searchParams }: Props) {
  const { check, teacher } = await ownCheck((await params).id);
  settle({ checkId: check.id });
  const { student } = await searchParams;
  const one = typeof student === "string" ? reviewPayload(teacher.id, student) : null;
  if (student !== undefined && !one) notFound();
  const { finished, marked } = reviewCounts(check.id);
  return (
    <Desk
      key={one?.id ?? "queue"}
      check={{ id: check.id, title: check.title, demo: check.isDemo }}
      start={one ? [{ id: one.id, label: one.label }] : reviewQueue(check.id)}
      single={Boolean(one)}
      finished={finished}
      marked={marked}
      rubric={readRubric(check)}
      rate={teacher.playbackRate}
      shortcuts={teacher.shortcutsOn}
      usual={medianMarking(teacher.id)}
    />
  );
}
