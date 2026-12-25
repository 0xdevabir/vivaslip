import type { Metadata } from "next";

export const metadata: Metadata = { title: "Checks" };

export default function ChecksPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
      <h1 className="text-3xl">Your checks</h1>
      <p className="mt-4">You have no checks yet.</p>
    </main>
  );
}
