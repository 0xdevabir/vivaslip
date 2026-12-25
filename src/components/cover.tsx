/** The cover of the blue book: a blue band with a pasted white label that holds the title. */
export function Cover({
  title,
  lines,
  demo,
  aside,
}: {
  title: string;
  lines: { name: string; value: React.ReactNode }[];
  demo?: boolean;
  aside?: React.ReactNode;
}) {
  return (
    <div className="cover">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-5 pb-10 pt-6 lg:grid-cols-[minmax(0,34rem)_1fr] lg:gap-14">
        <div className="cover-label px-6 pb-7 pt-6 sm:px-8">
          <h1 className="text-[1.75rem] sm:text-3xl">
            {demo ? "Demo: " : ""}
            {title}
          </h1>
          <dl className="mt-3">
            {lines.map((line) => (
              <div className="cover-line" key={line.name}>
                <dt>{line.name}</dt>
                <dd>{line.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        {aside ? <div>{aside}</div> : null}
      </div>
    </div>
  );
}
