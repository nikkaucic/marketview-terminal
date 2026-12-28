import Link from "next/link";

// Every asset on the book, ranked: tested score first, then how the rules
// read today. A name with an earned edge sorts above a name with a loud but
// untested bias; today, with no edge earned anywhere, the readings order the
// list and the score column says 0 all the way down. Every row opens the
// company page, where each reading sits beside its evidence.

const money = (v) => (v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pct = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%`);
const detail = (card, name) => (card.components || []).find((c) => c.name === name)?.detail || {};

export default function TopSetups({ scorecards, decisions }) {
  const verdicts = Object.fromEntries((decisions || []).map((d) => [d.ticker, d]));
  const rows = (scorecards.cards || [])
    .filter((c) => !c.refused)
    .map((c) => ({
      ...c,
      bias: c.bias || { bullish: 0, bearish: 0, net: 0 },
      verdict: verdicts[c.asset],
      drawdown: detail(c, "distance from 52-week high").drawdown,
      vol: detail(c, "realised volatility").annualised,
    }))
    .sort((a, b) => b.score - a.score || b.bias.net - a.bias.net || a.asset.localeCompare(b.asset));
  const refused = (scorecards.cards || []).filter((c) => c.refused);
  const earned = rows.filter((r) => r.counted > 0).length;

  return (
    <section className="wide" id="setups">
      <h2>Top setups <span className="badge">{rows.length} assets · prices to {scorecards.builtAt}</span></h2>
      <div className="explain">
        <b>Scored the way EdgeFinder scores, tested the way it does not.</b>{" "}
        {rows.filter((r) => (r.group || "reference") === "reference").length} reference
        assets — an index, a stock, a metal, a cryptocurrency — then{" "}
        {rows.filter((r) => r.group === "watchlist").length} sealed names and{" "}
        {rows.filter((r) => r.group === "sector").length} sector ETFs, the same machinery
        for all. Each carries the five pre-registered rules; a rule counts toward the
        score only if following it beat buying on any day on that asset&rsquo;s own
        history at twelve months, after correcting for the thirty tests in the family.
        One asset is a small sample — three to twelve independent periods per rule —
        so &ldquo;not distinguishable from chance&rdquo; means one history cannot tell;
        the pooled study lower down is the stronger evidence. Rebuilt nightly by{" "}
        <code>python -m apps.cli.scorecard</code>.
      </div>
      <div className="finding">
        {earned === 0
          ? "No asset has a rule that beats holding on its own history, so every tested score is 0 and the list is ordered by how the rules read today — a fact about prices, not a forecast."
          : `${earned} of ${rows.length} assets carry at least one rule that beats holding on its own history; they rank first.`}
      </div>
      <div className="chart-scroll">
        <table>
          <thead>
            <tr>
              <th className="left">asset</th><th className="left">group</th>
              <th>price</th><th>readings ▲</th><th>▼</th><th>net</th>
              <th>tested score</th><th>earned</th><th className="left">the analysts</th>
              <th>off 52w high</th><th>vol</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.asset}>
                <td className="rowlabel"><Link href={`/co/${r.asset}`} className="tick">{r.label}</Link></td>
                <td className="clause">{r.group || "reference"}</td>
                <td className="mono">{money(r.price)}</td>
                <td className="good">{r.bias.bullish}</td>
                <td className="warn">{r.bias.bearish}</td>
                <td className={r.bias.net > 0 ? "good" : r.bias.net < 0 ? "warn" : "secondary"}>{r.bias.net > 0 ? "+" : ""}{r.bias.net}</td>
                <td className={r.counted ? "lead" : "secondary"}>{r.score > 0 ? "+" : ""}{r.score}</td>
                <td className="secondary">{r.counted}/{r.candidates}</td>
                <td className="left">
                  {r.verdict ? (
                    <>
                      <span className={`verdict v-${(r.verdict.decision || "none").toLowerCase()}`}>{r.verdict.decision}</span>
                      <span className="secondary"> {r.verdict.conviction}/100</span>
                    </>
                  ) : <span className="secondary">—</span>}
                </td>
                <td className={r.drawdown != null && r.drawdown < -0.15 ? "warn" : ""}>{pct(r.drawdown)}</td>
                <td>{r.vol == null ? "—" : `${(r.vol * 100).toFixed(0)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="foot">
        Readings are today&rsquo;s rule states, untested. The tested score counts
        only rules whose own history beat buying on any day at twelve months,
        after correcting for thirty tests. The analysts&rsquo; verdict is the
        sealed fundamental decision where one exists.
        {refused.length > 0 && <> Not carded: {refused.map((c) => `${c.asset} (${String(c.refused).split(":")[0]})`).join(", ")}.</>}
      </p>
    </section>
  );
}
