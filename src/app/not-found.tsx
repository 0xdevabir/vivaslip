import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto w-full max-w-xl flex-1 px-5 py-20">
      <h1 className="text-3xl">There is nothing at this address</h1>
      <p className="mt-4">
        The link may be mistyped, or the page may have been deleted. If you are a student, ask your teacher for the link
        again.
      </p>
      <p className="mt-6">
        <Link href="/">Go to the start page</Link>
      </p>
    </main>
  );
}
