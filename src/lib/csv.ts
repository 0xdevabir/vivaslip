/** Spreadsheets run a cell that starts like this as a formula. An apostrophe in front keeps it plain text. */
const RISKY = /^[=+\-@\t\r]/;

function cell(value: string | number): string {
  if (typeof value === "number") return String(value);
  const safe = RISKY.test(value) ? `'${value}` : value;
  return /[",\r\n']/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export const toCsv = (rows: (string | number)[][]): string => rows.map((row) => row.map(cell).join(",") + "\r\n").join("");

/** Always a download, never kept by a cache. The mark at the start tells Excel that the text is UTF-8. */
export function csvResponse(name: string, rows: (string | number)[][]): Response {
  const file = `${name.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "vivaslip"}.csv`;
  return new Response(`\uFEFF${toCsv(rows)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
