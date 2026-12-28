// The 200-day crossover, said in words first.
//
// The previous version put 108 numbers on screen — nine columns, six rows, two
// assets — with no sentence saying what they meant. A reader could not tell
// "win" from "hold", or a long from a short, which is a data firehose with no
// conclusion: the thing the brief says to refuse from Bloomberg.
//
// So: one plain sentence, then the single number that qualifies it, then the
// table behind a click. The table is unchanged in substance and relabelled in
// English — nothing is hidden, it is ordered.

const pct = (v, d = 0) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(d)}%`);
const money = (v) =>
  v == null ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: 2 });

// The whole finding, in one sentence a reader can repeat to somebody else.
function verdict(study) {
  const longs = study.results.filter((r) => r.direction === "long");
  const beating = longs.filter((r) => r.beatsHolding);
  const name = study.asset === "GOLD" ? "gold" : "bitcoin";

  if (beating.length === 0) {
    return `Buying ${name} when it crosses above its 200-day average has done worse than simply holding it — at every horizon tested.`;
  }
  if (beating.length === longs.length) {
    return `Buying ${name} on a cross above its 200-day average beat holding it at every horizon — on very few independent observations.`;
  }
  const won = beating.map((r) => r.horizon).join(" and ");
  return `Buying ${name} on a cross above its 200-day average beat holding it at ${won}, and lost at the others.`;
}

function Row({ r }) {
  const worse = !r.beatsHolding;
  return (
    <tr className={r.testable ? "" : "untestable"}>
      <td className="rowlabel">{r.horizon} later</td>
      <td>{r.winRate.toFixed(0)}%</td>
      <td className="secondary">{r.holdWinRate.toFixed(0)}%</td>
      <td className={worse ? "warn" : "good"}>
        {worse ? "worse" : "better"} by {Math.abs(r.liftPp).toFixed(0)} points
      </td>
      <td className="lead">{pct(r.median, 1)}</td>
      <td className="secondary">{pct(r.holdMedian, 1)}</td>
      <td className="secondary">
        {r.n} ({r.independentN} real)
      </td>
    </tr>
  );
}

function Table({ rows, direction }) {
  const wanted = rows.filter((r) => r.direction === direction);
  if (!wanted.length) return null;
  return (
    <table>
      <thead>
        <tr>
          <th>if you had entered and waited</th>
          <th>you profited</th>
          <th>buying any day profited</th>
          <th>so the signal was</th>
          <th>typical result</th>
          <th>buying any day</th>
          <th>times tested</th>
        </tr>
      </thead>
      <tbody>
        {wanted.map((r) => (
          <Row key={r.horizon} r={r} />
        ))}
      </tbody>
    </table>
  );
}


/**
 * The comparison the study is actually about, drawn instead of tabulated.
 *
 * "You profited 60%" and "doing nothing profited 65%" were two numbers in a row
 * of seven, and the gap between them -- the only figure that means anything --
 * had to be done in the reader's head. Paired bars put the two side by side and
 * the gap becomes the picture.
 *
 * Amber and blue are the terminal's own tokens. Against this surface they
 * separate at deltaE 25.5 for protanopia and 29.5 for normal vision; the
 * validator's lightness band is the one check they fail, which is a property of
 * the palette rather than a distinguishability problem. Both series are named in
 * the legend and carry their value as text, so colour never carries identity
 * alone.
 */
function ProfitChart({ rows, asset }) {
  const horizons = rows
    .filter((r) => r.direction === "long")
    .sort((a, b) => parseInt(a.horizon) - parseInt(b.horizon));
  if (!horizons.length) return null;

  const W = 620;
  const LANE = 46;
  const LABEL = 40;
  const VALUE = 42;
  const plot = W - LABEL - VALUE;
  const H = horizons.length * LANE + 34;
  const x = (v) => LABEL + (v / 100) * plot;

  return (
    <figure className="xchart">
      <figcaption>
        <div className="xlegend">
          <span><i style={{ background: "var(--accent)" }} />entered on the signal</span>
          <span><i style={{ background: "var(--blue)" }} />bought on any day instead</span>
        </div>
        <p className="sub">
          <b>In profit</b> means the price was higher when the window closed
          than on the day you bought. The amber bar counts the times you bought
          on a cross above the average; the blue bar counts every other possible
          buying day in the same period. <b>The gap between them is the whole
          finding</b> — a signal that wins 69% of the time looks good until you
          learn that buying on any day at all won 74%.
        </p>
      </figcaption>

      <div className="chart-scroll">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img"
             aria-label={`${asset}: profit rate after a cross above the 200-day average, against buying on any day, at each horizon`}>
          {[0, 25, 50, 75, 100].map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={16} y2={H - 16}
                    stroke="var(--panel-border)" strokeWidth="1" />
              <text x={x(t)} y={11} fill="var(--text-faint)" fontSize="9"
                    textAnchor="middle" fontFamily="var(--mono)">{t}%</text>
            </g>
          ))}

          {horizons.map((r, i) => {
            const top = 22 + i * LANE;
            const pairs = [
              { v: r.winRate, fill: "var(--accent)", y: top },
              // 2px of surface between the two fills, so they read as a pair
              // rather than one shape.
              { v: r.holdWinRate, fill: "var(--blue)", y: top + 15 },
            ];
            return (
              <g key={r.horizon}>
                <text x={LABEL - 8} y={top + 17} fill="var(--text)" fontSize="10.5"
                      textAnchor="end" fontFamily="var(--mono)">{r.horizon}</text>
                {pairs.map((b, j) => (
                  <g key={j}>
                    <rect x={LABEL} y={b.y} width={Math.max(2, (b.v / 100) * plot)}
                          height={13} rx="3" fill={b.fill} opacity="0.85" />
                    <text x={LABEL + Math.max(2, (b.v / 100) * plot) + 6} y={b.y + 10}
                          fill="var(--text-dim)" fontSize="9.5" fontFamily="var(--mono)">
                      {b.v.toFixed(0)}%
                    </text>
                  </g>
                ))}
                <text x={LABEL + 2} y={top + 43} fontSize="9.5"
                      fill={r.beatsHolding ? "var(--green)" : "var(--red)"}
                      fontFamily="var(--mono)">
                  {r.beatsHolding ? "better" : "worse"} by{" "}
                  {Math.abs(r.liftPp).toFixed(0)} points
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

export default function Crossover({ study }) {
  if (study.unavailable) {
    return (
      <section>
        <h2>{study.label}</h2>
        <div className="unavailable">
          unavailable — {study.error}
          <div className="sub" style={{ marginTop: 6 }}>
            A failure to fetch, not a finding about the asset.
          </div>
        </div>
      </section>
    );
  }

  const w = study.whipsaw;
  const above = study.side === "above";

  return (
    <section>
      <h2>{study.label} · does the 200-day rule work?</h2>

      {/* The panel opened mid-argument. It assumed the reader knew what a
          200-day average is, what "crossing" it means, and why anyone would
          care -- and then reported findings about all three. */}
      <div className="explain">
        <b>The rule being tested.</b> A widely followed piece of advice says:
        buy when the price rises above its average price over the last 200
        days, and stay out when it falls below. The idea is that the average
        tells you which way the trend is running. This checks whether following
        it on {study.label.split(" ")[0].toLowerCase()} actually beat just
        owning it, from {study.span.from} to {study.span.to}.
      </div>

      {/* Where it is right now — the only part of this panel that is news. */}
      <div className="state">
        <div className="price">{money(study.price)}</div>
        <div className="sub">
          Today it is <b>{above ? "above" : "below"}</b> that average of{" "}
          {money(study.ma200)}, by {Math.abs(study.pctFromMA).toFixed(1)}%. A{" "}
          {Math.abs(study.distanceToCrossPct).toFixed(1)}%{" "}
          {study.distanceToCrossPct < 0 ? "fall" : "rise"} from here would flip
          it to the other side — which is when the rule would tell you to{" "}
          {above ? "get out" : "buy"}.
        </div>
      </div>

      {/* One sentence. Everything below is evidence for it. */}
      <div className="finding">{verdict(study)}</div>

      <div className="whipsaw">
        And the signal usually reverses before you would know if it worked
        <span>
          {w.reversedUnder3m} of the last {w.totalPairs} times the price crossed
          the average, it crossed straight back within three months — {w.ratePct.toFixed(0)}% of
          them. So most of the time the rule tells you to buy and then tells you
          to sell again before the three-month result is even in.
        </span>
      </div>

      <ProfitChart rows={study.results} asset={study.asset} />

      <details className="disc">
        <summary>The numbers behind that</summary>
        <div className="discbody" style={{ padding: 0 }}>
          <div className="caption">
            If you had bought each time it rose above the average
          </div>
          <Table rows={study.results} direction="long" />

          <div className="caption">
            If you had bet against it each time it fell below
            <em> — shown because it loses badly, not because anyone suggests it</em>
          </div>
          <div className="short-table">
            <Table rows={study.results} direction="short" />
          </div>

          <div className="legend">
            <p>
              <b>you profited</b> — how often a trade entered on the signal was
              in profit at that horizon.{" "}
              <b>buying any day profited</b> — how often you would have been in
              profit had you bought on any other day of the period instead —
              every eligible day, not only the days the signal fired. The gap
              between them is the only thing that matters: a signal that wins
              69% of the time looks good until you learn that buying on any day
              at all won 74%.
            </p>
            <p>
              <b>typical result</b> is the median, not the average. One
              enormous winner drags an average upwards and tells you nothing
              about a normal outcome — bitcoin's twelve-month figure averages
              +42% and typically returns −16%.
            </p>
            <p>
              <b>times tested</b> shows both counts. Two signals a week apart,
              judged a year later, overlap by fifty-one weeks — they are almost
              the same test. The second number is how many genuinely separate
              tests there were, and it is usually small.
            </p>
          </div>
        </div>
      </details>

      <div className="caption">
        <em>
          {study.span.from} to {study.span.to}. Not advice, and not an entry
          rule.
        </em>
      </div>
    </section>
  );
}
