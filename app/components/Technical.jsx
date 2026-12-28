// What the price is doing, and what following it has been worth on this
// asset's own history. The scorecard, as a section of the company page.
//
// Every rule shows its reading today beside the tested result of following
// that reading at twelve months -- the horizon the terminal's decisions are
// graded on -- against buying on any day, corrected for the thirty tests in
// the family. A reading counts toward the score only if it beat holding. On
// the evidence, that is usually none of them, and the first line says so.

const pct = (v, d = 0) => (v == null ? "—" : `${v.toFixed(d)}%`);
const money = (v) =>
  v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Direction({ c }) {
  if (c.direction === 0) return <span className="secondary">—</span>;
  return <span className={c.direction > 0 ? "good" : "warn"}>{c.direction > 0 ? "+1" : "−1"}</span>;
}

function Counted({ c }) {
  if (c.kind !== "technical") return <span className="secondary">never</span>;
  if (c.counted) return <span className="good">yes</span>;
  if (c.beatsHold === false && /WORSE/.test(c.evidence))
    return <span className="warn">no — reliably worse</span>;
  if (c.beatsHold === false) return <span className="secondary">no — not distinguishable</span>;
  return <span className="secondary">not testable</span>;
}

function Family({ rows, judged }) {
  if (!rows?.length) return null;
  return (
    <details className="disc">
      <summary>
        every test on this asset
        <span className="badge">{rows.length} tests · judged at {judged}</span>
      </summary>
      <div className="discbody">
        <div className="chart-scroll">
          <table>
            <thead>
              <tr>
                <th className="left">rule</th><th>side</th><th>horizon</th>
                <th>signals</th><th>independent</th><th>win</th><th>hold</th>
                <th>lift</th><th>p (corrected)</th><th>survives</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.indicator}-${r.direction}-${r.horizon}`}
                    className={r.horizon === judged ? "" : "short-table"}>
                  <td className="left">{r.indicator}</td>
                  <td>{r.direction}</td>
                  <td>{r.horizon}</td>
                  <td>{r.signals}</td>
                  <td>{r.independent}</td>
                  <td>{pct(r.winRate)}</td>
                  <td>{pct(r.holdRate)}</td>
                  <td className={r.liftPp > 0 ? "good" : "warn"}>{r.liftPp > 0 ? "+" : ""}{r.liftPp}</td>
                  <td>{r.pHolm}</td>
                  <td>{r.survives ? (r.liftPp > 0 ? "beats holding" : "worse than holding") : "no"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="foot">
          Rows at other horizons are shown faded: reported, and unable to admit a
          component. Independent periods are calendar time, not signal count —
          overlapping signals are one observation. One asset is a small sample:
          &ldquo;not distinguishable from chance&rdquo; means one history cannot
          tell, not that the rule works; the pooled study across the book is the
          stronger evidence.
        </p>
      </div>
    </details>
  );
}

export default function Technical({ card, judged, compact = false }) {
  if (!card) return null;
  if (card.refused) {
    return <div className="unavailable">no scorecard: {card.refused}</div>;
  }
  const technical = card.components.filter((x) => x.kind === "technical");
  const seasonalRisk = card.components.filter((x) => x.kind === "seasonal" || x.kind === "risk");
  const bias = card.bias || { bullish: 0, bearish: 0, net: 0 };
  const scoreCls = card.counted === 0 ? "v-none" : card.score > 0 ? "v-buy" : card.score < 0 ? "v-avoid" : "v-wait";
  return (
    <>
      <div className="verdict">
        <span className={`vbadge ${scoreCls}`}>tested score {card.score > 0 ? "+" : ""}{card.score}</span>
        <span className="vnum">{card.counted}<span className="vsub">/{card.candidates} rules earn a place</span></span>
        <span className="vsep">·</span>
        <span className="vfield">
          <span className="vlab">readings</span>{" "}
          <span className={bias.net > 0 ? "good" : bias.net < 0 ? "warn" : "secondary"}>
            {bias.bullish}▲ {bias.bearish}▼ net {bias.net > 0 ? "+" : ""}{bias.net}
          </span>{" "}
          <span className="vsub">untested</span>
        </span>
        <span className="vfield"><span className="vlab">prices to</span> {card.asOf}</span>
        <span className="vfield"><span className="vlab">history</span> {card.bars.toLocaleString("en-US")} bars</span>
      </div>
      <div className="finding">{card.headline}</div>
      <div className="caption">Rules <em>— judged at {judged}, on this asset&rsquo;s own history</em></div>
      <div className="chart-scroll">
        <table>
          <thead>
            <tr>
              <th className="left">rule</th><th className="left">today</th><th>reads</th>
              <th className="left">what following it has been worth here</th><th>counts</th>
            </tr>
          </thead>
          <tbody>
            {technical.map((x) => (
              <tr key={x.name}>
                <td className="rowlabel">{x.name}</td>
                <td className="clause">{x.state}</td>
                <td><Direction c={x} /></td>
                <td className="clause">{x.evidence}</td>
                <td><Counted c={x} /></td>
              </tr>
            ))}
            {seasonalRisk.map((x) => (
              <tr key={x.name} className="untestable">
                <td className="rowlabel">{x.name}</td>
                <td className="clause">{x.state}</td>
                <td><Direction c={x} /></td>
                <td className="clause">{x.evidence}</td>
                <td><Counted c={x} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!compact && <Family rows={card.family} judged={judged} />}
    </>
  );
}

// Positioning and sentiment rows, where the asset has them. Shown with both
// dates -- what the report is about and when it was knowable -- and never
// counted: no positioning or sentiment rule has been pre-registered and
// tested against holding.
export function Context({ rows }) {
  if (!rows?.length) return null;
  return (
    <div className="chart-scroll">
      <table>
        <thead>
          <tr><th className="left">source</th><th className="left">today</th><th className="left">status</th></tr>
        </thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.name}>
              <td className="rowlabel">{x.name}</td>
              <td className="clause">{x.state}</td>
              <td className="clause">{x.evidence}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export { money };
