import Link from "next/link";

/** The mark is a small blue book: cover, pasted label, one highlighted line. */
export function Wordmark({ href = "/", light = false }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className={`inline-flex min-h-11 items-center gap-2.5 text-xl font-bold no-underline ${light ? "text-sheet" : "text-ink"}`}>
      <svg width="22" height="28" viewBox="0 0 24 30" aria-hidden="true">
        <path fill={light ? "#fff" : "#1d4c7a"} d="M0 0h24v30H0z" />
        <path fill={light ? "#1d4c7a" : "#fff"} d="M4 5h16v11H4z" />
        <path fill="#ffe561" d="M6 7.5h9v3H6z" />
        <path fill={light ? "#fff" : "#14202e"} d="M6 12.5h12v1H6z" />
      </svg>
      VivaSlip
    </Link>
  );
}
