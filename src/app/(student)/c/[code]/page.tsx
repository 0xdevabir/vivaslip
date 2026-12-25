import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { Notice } from "@/components/notice";
import { StudentPage } from "@/components/student-page";
import { getDb } from "@/db/client";
import { teachers } from "@/db/schema";
import { currentStudent } from "@/lib/access";
import { isOpen } from "@/lib/checks";
import { findCheckByCode, noticeFacts } from "@/lib/students";
import { enterAction } from "../../actions";

export const metadata: Metadata = { title: "Before you start" };

export default async function EntryPage({ params }: { params: Promise<{ code: string }> }) {
  const check = findCheckByCode((await params).code) ?? notFound();
  const teacher = getDb().select({ name: teachers.name }).from(teachers).where(eq(teachers.id, check.teacherId)).get();
  const student = await currentStudent();
  const known = student?.check.id === check.id ? student.participant : null;

  return (
    <StudentPage title={check.title} demo={check.isDemo}>
      {known ? (
        <p className="notice mb-6">
          This device has already started as <strong>{known.label}</strong>. <Link href="/s">Go on from there</Link>
        </p>
      ) : null}
      {!isOpen(check) ? (
        <section className="sheet px-5 py-6 sm:px-8">
          <h2 className="text-xl">This check has closed</h2>
          <p className="mt-3">Nobody new can start. If you have already taken part, open your private link to see your page. For anything else, ask your teacher.</p>
        </section>
      ) : check.entry === "list" ? (
        <section className="sheet px-5 py-6 sm:px-8">
          <h2 className="text-xl">Open your private link</h2>
          <p className="mt-3">In this check every student has their own link. Use the one your teacher sent you, or ask for it again.</p>
        </section>
      ) : (
        <Notice
          action={enterAction.bind(null, check.code)}
          facts={noticeFacts(check)}
          teacher={teacher?.name ?? ""}
          contact={check.contact}
          labelKind={check.labelKind}
          askLabel
        />
      )}
    </StudentPage>
  );
}
