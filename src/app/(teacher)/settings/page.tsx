import type { Metadata } from "next";
import { ActionForm, Field, FormMessage, Submit, Tick } from "@/components/form";
import { requireTeacher } from "@/lib/access";
import { deleteAccountAction, savePassword, saveProfile } from "./actions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const teacher = await requireTeacher();
  return (
    <main id="main" className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
      <h1 className="text-3xl">Settings</h1>
      <p className="mt-2 text-soft">Logged in as {teacher.email}</p>

      <section className="sheet mt-8 p-6 sm:p-8">
        <h2 className="text-xl">You</h2>
        <ActionForm action={saveProfile} className="mt-5 space-y-5">
          <Field name="name" label="Your name" hint="Students see this name." defaultValue={teacher.name} maxLength={80} />
          <Tick
            name="shortcuts"
            defaultChecked={teacher.shortcutsOn}
            hint="Switch this off if you use a screen reader or voice control that also uses single keys."
          >
            Use single-key shortcuts in the review desk
          </Tick>
          <FormMessage />
          <Submit>Save</Submit>
        </ActionForm>
      </section>

      <section className="sheet mt-6 p-6 sm:p-8">
        <h2 className="text-xl">Password</h2>
        <ActionForm action={savePassword} className="mt-5 space-y-5">
          <Field name="current" label="Current password" type="password" autoComplete="current-password" />
          <Field name="next" label="New password" hint="At least 10 characters." type="password" autoComplete="new-password" />
          <FormMessage />
          <Submit>Change password</Submit>
        </ActionForm>
      </section>

      <section className="sheet mt-6 p-6 sm:p-8">
        <h2 className="text-xl">Delete your account</h2>
        <p className="mt-2">
          Your account goes at once, with every check, every student in them, their work, recordings, scores and your comments. Download the
          results you need first.
        </p>
        <ActionForm
          action={deleteAccountAction}
          className="mt-5 space-y-5"
          confirm="Delete your account and everything in all of your checks? This can't be undone."
        >
          <Field name="password" label="Your password" type="password" autoComplete="current-password" />
          <FormMessage />
          <Submit busy="Deleting…" className="btn btn-quiet">
            Delete my account
          </Submit>
        </ActionForm>
      </section>
    </main>
  );
}
