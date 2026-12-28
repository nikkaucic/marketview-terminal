// Model history. What the formula alone -- no analyst -- would have said about
// this name on each past filing date, seeing only what was public that day,
// beside what the shares then did over the following year against the sector
// fund and SPY. One row per case. The analysts' sealed contract sits in the
// same list as a marker, because a reader will want the two side by side and
// must never mistake one for the other.
//
// Every figure comes from the engine's backtest export (snapshot.backtest),
// written on the machine that holds the evidence store. This file renders and
// cannot compute: no valuation, no decision and no return is worked out here.
//
// The rules carried over from the other panels:
//   - a fraction keeps its denominator: "9 of 16 windows (~6 independent)";
//   - a refusal is a row, in the REFUSED pink, never a blank;
//   - an outcome that cannot be measured yet says "open"; it is not a zero;
//   - the survivor sentence travels with every number.

import Link from "next/link";

const money = (v) =>
  v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v, d = 1) => (v == null ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(d)}%`);
const cls = (l) =>
  ({ BUY: "v-buy", WAIT: "v-wait", AVOID: "v-avoid", NO_ACTION: "v-none", REFUSED: "v-refused" }[l] || "v-none");
const GRID = { "10k": "10-K", april: "April", quarterly: "quarterly" };
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const Label = ({ l }) => (
  <span className={`verdict ${cls(l)}`}>{String(l || "—").replace(/_/g, " ")}</span>
);

function Ret({ v }) {
  if (v == null) return <span className="secondary">—</span>;
  return <span className={v > 0 ? "good" : v < 0 ? "warn" : ""}>{pct(v)}</span>;
}

// The engine's own words for how a measured window was measured. `full_path`
// is clean -- dividends on both legs, every bar present -- and carries no
// badge; anything else is shown as the engine wrote it.
const QUALITY_LABEL = {
  degraded_source: "degraded source",
  unscoreable: "unscoreable",
  partial_path: "partial path",
  terminal_only: "terminal only",
};
const qualityBadge = (q) =>
  q && q !== "full_path" ? <span className="badge">{QUALITY_LABEL[q] || q}</span> : null;

// name / sector / SPY, or the one word "open".
function Outcome({ o }) {
  if (!o) return <span className="secondary">open</span>;
  return (
    <>
      <Ret v={o.name} /> <span className="secondary">/</span> <Ret v={o.sector} />{" "}
      <span className="secondary">/</span> <Ret v={o.spy} />
      {qualityBadge(o.quality)}
    </>
  );
}

// "n of N (~k)": the count of scenario windows that priced the name below the
// entry, with the number of independent ones, because overlapping windows are
// not independent observations.
const Windows = ({ o }) =>
  o && o.total != null ? (
    <>
      {o.n} of {o.total}
      {o.independent != null && <span className="secondary"> (~{o.independent})</span>}
    </>
  ) : (
    "—"
  );

// The sealed contract as a row of the same shape, so it can sit in date order
// with the replayed cases. Its scenario-model version is read off the contract
// itself where the contract names one.
function sealedMarker(d) {
  if (!d?.decisionDate) return null;
  const w = /(\d+) of (\d+) windows \(~(\d+) independent\)/.exec(d.overvaluation?.summary || "");
  const version =
    /scenario-history-[\d.]+/.exec(d.overvaluation?.full || "")?.[0] || "scenario-history-1.0.0";
  const base = (d.scenarios || []).find((s) => s.name === "base");
  return {
    marker: true, asOf: d.decisionDate, entryDate: d.decisionDate, entryPrice: d.entryPrice,
    base: base?.targetPrice ?? null, conviction: d.conviction, label: d.decision, version,
    overvaluation: w ? { n: +w[1], total: +w[2], independent: +w[3] } : null,
  };
}

export default function ModelOnName({ ticker, rows: name, book, decision, schedule, trackRecord }) {
  // The section is hidden upstream when there is no export at all; this is
  // belt and braces so the component can never render a frame with nothing in it.
  if (!book) return null;

  if (!name || !(name.rows || []).length) {
    return (
      <div className="state">
        <span className="secondary">
          No backtest rows for {ticker}: it is not in cohort {book.cohort?.label || "A"}, or no
          filing of its own fell on the case grid. An absence, stated — not a refusal, and not a
          verdict.
        </span>
      </div>
    );
  }

  const rows = [...name.rows].sort((a, b) => String(a.asOf).localeCompare(String(b.asOf)));
  const marker = sealedMarker(decision);
  const list = marker
    ? [...rows, marker].sort((a, b) => String(a.asOf).localeCompare(String(b.asOf)))
    : rows;
  const decided = rows.filter((r) => !r.refusal);
  const refused = rows.length - decided.length;
  const measured = decided.filter((r) => r.outcome365).length;
  const a = name.agreesWithSealed;
  const clock = book.clock || {};
  const scored = trackRecord?.resolved?.length || 0;
  const checks = Object.values(trackRecord?.marks || {}).reduce((x, y) => x + y, 0);
  const firstGrade = schedule?.[0]?.due;

  return (
    <>
      {/* The spaces after </b> and after {ticker} are explicit: the JSX
          compiler drops the leading space of a text node that also carries an
          HTML entity, and "What this is.The" and "PEPat" were the result. */}
      <div className="explain">
        <b>What this is.</b>{" "}The arithmetic part of a decision — the three cash-flow stories,
        the count of past windows that price the shares below the day&rsquo;s close, the
        conviction score and the BUY / WAIT / AVOID rule — run on {ticker}{" "}at each past annual
        filing and each April, seeing only what was public that day. No analyst read anything,
        and none of it touches the record. Each row is then graded the way the track record
        grades: the shares&rsquo; total return over the following year, beside the sector fund
        and SPY.
      </div>

      {/* The header line: stability of the formula's answer, which is not the
          same thing as whether the answer was right. */}
      <div className="state">
        {a ? (
          <>
            Agrees with today&rsquo;s sealed verdict on <b>{a.agree}</b> of <b>{a.total}</b>{" "}
            filings <span className="secondary">(stability, not accuracy)</span>.
          </>
        ) : (
          <>
            No sealed verdict to agree with: the analysts have not sealed a contract for {ticker},
            so the rows below stand alone.
          </>
        )}{" "}
        <span className="sub">
          {decided.length} decided and {refused} refused across {plural(rows.length, "case")};{" "}
          {measured} of {decided.length} carry a one-year outcome so far.
        </span>
      </div>

      <div className="chart-scroll">
        <table className="bt-table">
          <thead>
            <tr>
              <th>date</th>
              <th className="left">grid</th>
              <th>entry</th>
              <th>base value</th>
              <th>windows below</th>
              <th>conviction</th>
              <th className="left">label</th>
              <th>1y name / sector / SPY</th>
              <th>3y</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r, i) =>
              r.marker ? (
                <tr key={`sealed-${i}`} className="bt-marker">
                  <td>{r.asOf}</td>
                  <td className="left"><span className="verdict v-none">sealed</span></td>
                  <td>{money(r.entryPrice)}</td>
                  <td>{money(r.base)}</td>
                  <td><Windows o={r.overvaluation} /></td>
                  <td>{r.conviction ?? "—"}</td>
                  <td className="left"><Label l={r.label} /></td>
                  <td className="left clause" colSpan={2}>
                    the analysts&rsquo; contract, sealed under <code>{r.version}</code>; not
                    expected to reproduce. <Link href="#grading">Graded on the forward clock.</Link>
                  </td>
                </tr>
              ) : r.refusal ? (
                <tr key={`${r.asOf}-${r.grid}`} className="bt-refused">
                  <td>{r.asOf}</td>
                  <td className="left">{GRID[r.grid] || r.grid}</td>
                  <td className="left clause" colSpan={7}>
                    <span className="verdict v-refused">REFUSED</span> at {r.refusal.stage}:{" "}
                    {r.refusal.reason}
                  </td>
                </tr>
              ) : (
                <tr key={`${r.asOf}-${r.grid}`}>
                  <td>{r.asOf}</td>
                  <td className="left">{GRID[r.grid] || r.grid}</td>
                  <td>
                    {money(r.entryPrice)}
                    {r.entryDate && r.entryDate !== r.asOf && (
                      <span className="secondary"> on {r.entryDate}</span>
                    )}
                  </td>
                  <td>{money(r.base)}</td>
                  <td><Windows o={r.overvaluation} /></td>
                  <td>{r.conviction ?? "—"}</td>
                  <td className="left">
                    <Label l={r.label} />
                    {r.labelUngated && r.labelUngated !== r.label && (
                      <span
                        className="badge"
                        title="what the decision rule says with the conviction gate bypassed; a recorded column, never a call"
                      >
                        ungated {String(r.labelUngated).replace(/_/g, " ")}
                      </span>
                    )}
                    {r.labelUngated && r.labelUngated !== r.label && (
                      <span className="vis-note">ungated: what the rule says with the conviction gate bypassed; a recorded column, never a call</span>
                    )}
                  </td>
                  <td><Outcome o={r.outcome365} /></td>
                  <td><Outcome o={r.outcome1095} /></td>
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>

      <p className="foot">{book.survivor}</p>
      <p className="foot">
        The formula&rsquo;s outcome windows: {clock.marksDone ?? 0} of {clock.marksTotal ?? 0}{" "}
        measured{clock.firstDue ? `; the next falls due ${clock.firstDue}` : ""}. The
        analysts&rsquo; clock, which grades the sealed call and not the formula: {scored} of{" "}
        {checks} checks done across the book
        {firstGrade
          ? `; ${ticker}'s first grade is due ${firstGrade}`
          : `; ${ticker} has no sealed call to grade`}
        . <code>{book.version}</code>
        {book.provenance?.runId ? <> · run <code>{book.provenance.runId}</code></> : null}.
      </p>
    </>
  );
}
