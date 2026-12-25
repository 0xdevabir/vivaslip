import { Wordmark } from "@/components/wordmark";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="cover flex flex-1 flex-col">
      <header className="mx-auto w-full max-w-md px-5 pt-6">
        <Wordmark light />
      </header>
      <main id="main" className="mx-auto w-full max-w-md px-5 pb-16 pt-8">
        <div className="cover-label px-7 py-8">{children}</div>
      </main>
    </div>
  );
}
