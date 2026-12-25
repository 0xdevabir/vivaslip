"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" className="mx-auto w-full max-w-xl flex-1 px-5 py-20">
      <h1 className="text-3xl">This page did not load</h1>
      <p className="mt-4">The server had a problem. Nothing you saved is lost. Try the page again.</p>
      <button type="button" className="btn mt-6" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
