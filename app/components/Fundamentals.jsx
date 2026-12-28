import Link from "next/link";

import { BUSINESS, VALUATION, fmt } from "@/lib/screenColumns";

// What the screen knows about this company, laid out for one name rather
// than five thousand. The same columns, the same formatters, the same rules:
// a ratio with a meaningless denominator is a blank, a foreign listing
// without a depositary ratio on file has no market cap, and every blank says why.

function Grid({ columns, row, title }) {
  return (
    <div className="fgrid">
      <div className="caption">{title}</div>
      <dl className="kv">
        {columns.map((c) => {
          const v = row[c.key];
          // `fromHigh` is a distance, not a result: neutral, as on the screen.
          const tone = c.kind === "pct" && v != null && c.key !== "fromHigh"
            ? (v > 0 ? "good" : v < 0 ? "warn" : "") : "";
          return (
            <div key={c.key}>
              <dt>{c.label}</dt>
              <dd className={`mono ${tone}`}>{fmt(c.kind, v)}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export default function Fundamentals({ row, companies }) {
  if (!row) return null;
  const notes = [];
  if (row.stale) notes.push(`The latest annual figures are for ${row.year}; nothing newer has been filed with tagged fundamentals.`);
  if (row.marginImplausible) notes.push("Operating income exceeds revenue in the latest filing, which is not a margin. Shown, flagged, and excluded from the screen by default.");
  if (row.valuationNote) notes.push(row.valuationNote + ".");
  if (row.depositaryRatio) notes.push(`Depositary ratio on file: one listed share is ${row.depositaryRatio} reported share${row.depositaryRatio === 1 ? "" : "s"}, from the company's own filing.`);
  if (row.fxConverted) notes.push(`Accounts in ${row.currency}, quote in ${row.quoteCurrency}: the market cap is converted at today's rate over last year's figures, which is the convention every provider follows and is not a figure any single rate produces.`);
  if (row.quoteStale) notes.push(`The last price is from ${row.quoteDate}, over a month old: a halted or barely-traded name.`);

  return (
    <>
      <div className="explain">
        Reported in <b>{row.currency}</b> for fiscal {row.year}
        {row.revenueTag ? <> · revenue tagged as <code>{row.revenueTag}</code></> : null}
        {row.quoteDate ? <> · priced {row.quoteDate}</> : null}
        {" "}· <Link href="/screen">see it among {(companies || 0).toLocaleString("en-US")} filers on the screen</Link>
      </div>
      <div className="fgrids">
        <Grid title="The business" columns={BUSINESS} row={row} />
        <Grid title="The price" columns={VALUATION} row={row} />
      </div>
      <p className="foot">A blank is a refusal, not a zero: a ratio whose denominator makes it meaningless — margin on negative revenue, return on negative equity — is left empty rather than shown as a number that sorts.</p>
      {notes.length > 0 && (
        <ul className="notes">
          {notes.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      )}
    </>
  );
}
