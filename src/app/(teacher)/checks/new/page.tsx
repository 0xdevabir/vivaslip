import type { Metadata } from "next";
import { requireTeacher } from "@/lib/access";
import { defaultRubric } from "@/lib/checks";
import { createCheckAction } from "../actions";
import { CheckForm } from "../check-form";

export const metadata: Metadata = { title: "New check" };

export default async function NewCheckPage() {
  const teacher = await requireTeacher();
  return (
    <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
      <h1 className="text-3xl">New check</h1>
      <p className="mt-2 max-w-xl">Settings first. Next you look at the questions, and then you open the check for students.</p>
      <CheckForm
        action={createCheckAction}
        submit="Save and look at the questions"
        values={{
          title: "",
          promptText: "",
          labelKind: "name",
          entry: "link",
          questionCount: 3,
          thinkSeconds: 30,
          answerSeconds: 60,
          questionMode: "auto",
          allowTypedForAll: false,
          contact: teacher.email,
          closesAt: null,
          retentionDays: 30,
          rubric: defaultRubric,
        }}
      />
    </main>
  );
}
