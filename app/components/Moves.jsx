"use client";

import { Ticker } from "@/app/components/Panels";

/**
 * What actually moved, at the top of the page, because it is the answer to the
 * question a reader arrives with.
 *
 * The dashboard looked identical week to week, and mostly that is correct: 39
 * sealed decisions do not change, and nothing resolves until 27 September. But
 * prices move every day and the page had no way to say so. The only price
 * signal it carried was the trigger, which has nothing to report for 18 of the
 * 39 and waits for a 40-90% fall on the rest -- so Amgen fell 10.7% since it
 * was sealed and the terminal was silent.
 *
 * Two rules hold this to being information rather than advice.
 *
 * **A move is not a verdict.** "Down 10.7% since the thesis was written" is a
 * fact about a price. It is not a buy signal, not an argument, and not a change
 * in the thesis -- the sealed view still belongs to the day it was made. The
 * strip says what happened and stops.
 *
 * **Quiet is a result too.** When nothing has moved it says so, rather than
 * lowering the bar until something qualifies. A panel that always finds
 * something is a panel that is always ignored.
 */

const pct = (v) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`);
const money = (v) =>
  v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2,
                                                maximumFractionDigits: 2 });

function Cell({ value }) {
  if (value == null) return <td className="secondary">—</td>;
  return (
    <td className={value > 0 ? "good" : value < 0 ? "warn" : "secondary"}>
      {pct(value)}
    </td>
  );
}

/**
 * What the engine says today, beside what it said when the thesis was sealed.
 *
 * Deliberately shows both, because the verdict alone is the least interesting
 * part. "AVOID -> AVOID" is the useful sentence about a name that just fell
 * 10.7%: the fall did not make it attractive. A single "AVOID" would read as
 * the sealed view being restated.
 *
 * These are never scored and never counted. They were re-read *because* the
 * price moved, which is the most flattering moment to re-run an engine, so the
 * selection is stated in the panel's own footnote rather than left implied.
 */
function FreshCell({ look, sealed }) {
  if (!look) return <td className="secondary">—</td>;
  if (look.refused) {
    return <td className="secondary" title={look.refused}>could not<span className="vis-note">{look.refused}</span></td>;
  }
  return (
    <td className={look.changedItsMind ? "warn" : "secondary"}>
      {sealed === look.decision
        ? `still ${look.decision.toLowerCase()}`
        : `${sealed} → ${look.decision}`}
      {look.conviction != null && (
        <span className="sub"> · conviction {look.conviction}</span>
      )}
    </td>
  );
}

export default function Moves({ panel, freshLooks, id }) {
  if (!panel?.ok) return null;
  const rows = panel.rows || [];
  // Keyed by ticker: at most one re-read per name per day.
  const fresh = Object.fromEntries(
    (freshLooks?.rows || []).map((f) => [f.ticker, f]));
  if (!rows.length) return null;

  const notable = rows.filter((r) => r.notable);
  const blocked = rows.filter((r) => r.unmeasurable);
  const pricedOn = rows[0]?.pricedOn;

  return (
    <section id={id} className="wide">
      <h2>What moved</h2>

      <div className="explain">
        Every sealed name, priced to {pricedOn}. <b>A move is not a verdict</b> —
        the sealed view still belongs to the day it was made, and nothing here
        changes a thesis. It is what the price did, so you can decide whether to
        look.
      </div>

      {notable.length === 0 ? (
        <div className="finding">
          Nothing moved enough to report: no name is up or down 4% in a day, 8%
          in a week, or 10% since its thesis was written. Quiet is a result, and
          the alternative is lowering the bar until something qualifies.
        </div>
      ) : (
        <>
          <div className="finding">
            {notable.length} of {rows.length}{" "}
            {notable.length === 1 ? "name has" : "names have"} moved enough to
            mention.
          </div>
          <div className="chart-scroll">
            <table>
              <thead>
                <tr>
                  <th>ticker</th>
                  <th className="left">what happened</th>
                  <th>sealed at</th>
                  <th>now</th>
                  <th>day</th>
                  <th>week</th>
                  <th>since sealed</th>
                  <th>re-read today</th>
                </tr>
              </thead>
              <tbody>
                {notable.map((r) => (
                  <tr key={r.ticker}>
                    <td className="rowlabel"><Ticker symbol={r.ticker} /></td>
                    <td className="coname left">{r.headline}</td>
                    <td className="secondary">{money(r.sealedPrice)}</td>
                    <td>{money(r.price)}</td>
                    <Cell value={r.pastDay} />
                    <Cell value={r.pastWeek} />
                    <Cell value={r.sinceSeal} />
                    <FreshCell look={fresh[r.ticker]} sealed={r.decision} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {Object.keys(fresh).length > 0 && (
            <div className="whipsaw">
              A re-read is an opinion, not part of the record
              <span>
                These names were read again <b>because their price moved</b>,
                which is the most flattering moment to re-run an engine: the
                price fell, so the arithmetic improves before anything about the
                business has been re-established. Nothing chosen that way can
                join the forward record — it would be a set selected on price
                sitting alongside 39 drawn in an order fixed before any outcome
                was visible. So these are never scored, never marked, and never
                counted. They are dated today and they sit beside the sealed
                thesis rather than replacing it.
              </span>
            </div>
          )}
        </>
      )}

      {blocked.length > 0 && (
        <div className="whipsaw">
          {blocked.length} could not be measured
          <span>
            These closes are unadjusted, so a split inside the window would show
            as a huge false move. A 2-for-1 is not a 50% fall, and printing it as
            one would be the loudest wrong number on the page:{" "}
            {blocked.map((r, i) => <span key={r.ticker}>{i ? ", " : ""}<Ticker symbol={r.ticker} /></span>)}.
          </span>
        </div>
      )}

      <details className="disc">
        <summary>Why this is separate from the trigger</summary>
        <div className="discbody">
          <p>
            The other price signal on this page asks a narrow question:{" "}
            <i>at what price would this sealed thesis clear the decision rule?</i>{" "}
            That is the right question for deciding whether to spend money
            re-researching something, and the wrong one for noticing that
            anything happened.
          </p>
          <p>
            <b>It is silent for most of the record.</b> A trigger needs a
            conviction above the acting threshold and a decision that was not
            already a buy, so 18 of the 39 have no trigger at all. And where
            there is one it waits for a fall of 40% to 90%.
          </p>
          <p>
            This needs neither — only two prices — so it covers all 39. It also
            cannot tell you anything about <i>why</i> a price moved. For that,
            the filings list below is the other half.
          </p>
        </div>
      </details>
    </section>
  );
}
