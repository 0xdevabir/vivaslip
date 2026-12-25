import { Wordmark } from "./wordmark";

/** The student's page: a blue cover with the title on its label, then one sheet. */
export function StudentPage({ title, demo, lines, children }: { title: string; demo?: boolean; lines?: { name: string; value: React.ReactNode }[]; children: React.ReactNode }) {
  return (
    <>
      <header className="cover">
        <div className="mx-auto w-full max-w-3xl px-4 pb-7 pt-3 sm:px-6">
          <Wordmark light />
          <div className="cover-label mt-3 px-6 pb-6 pt-5">
            <h1 className="text-2xl sm:text-[1.75rem]">
              {demo ? "Demo: " : ""}
              {title}
            </h1>
            {lines ? (
              <dl className="mt-2">
                {lines.map((line) => (
                  <div className="cover-line" key={line.name}>
                    <dt>{line.name}</dt>
                    <dd>{line.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-6 sm:px-6">
        {demo ? <p className="demo-strip">Demo: {title}</p> : null}
        {children}
      </main>
    </>
  );
}
