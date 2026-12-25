import Link from "next/link";
import { logOut } from "@/app/(account)/actions";
import { Wordmark } from "@/components/wordmark";
import { requireTeacher } from "@/lib/access";

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  await requireTeacher();
  return (
    <>
      <header className="cover print:hidden">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 px-5 py-2">
          <Wordmark href="/checks" light />
          <nav aria-label="Main" className="-ml-2.5 flex items-center gap-1 sm:ml-0">
            <Link href="/checks" className="inline-flex min-h-11 items-center px-2.5 text-sheet no-underline hover:underline">
              Checks
            </Link>
            <Link href="/settings" className="inline-flex min-h-11 items-center px-2.5 text-sheet no-underline hover:underline">
              Settings
            </Link>
            <form action={logOut}>
              <button type="submit" className="inline-flex min-h-11 items-center px-2.5 text-sheet hover:underline">
                Log out
              </button>
            </form>
          </nav>
        </div>
      </header>
      {children}
    </>
  );
}
