"use client";

/**
 * Five rules institutions cite, tested against buying on any day.
 *
 * The result is that none of them beats it, and the way to show that is a
 * zero-centred chart where every bar hugs the line. A table of fifteen p-values
 * asks the reader to conclude nothing; a picture of fifteen bars at zero says
 * it.
 *
 * The short side is drawn separately and labelled as a control. All fifteen of
 * those "survive" the correction with gaps of -20 to -48 points, because
 * shorting anything over 2011-2026 lost -- the comparison itself was profitable
 * 62% of the time at three months. Putting them in the same chart as the long
 * side would show fifteen huge significant bars beside fifteen flat ones and
 * invite exactly the wrong reading.
 */

const RULES = [
  "200-day cross",
  "50/200 golden cross",
  "12-month momentum",
  "RSI(14) oversold",
  "52-week high",
];

function GapChart({ rows }) {
  if (!rows.length) return null;

  const W = 660;
  const ROW = 20;
  const LABEL = 168;
  const H = rows.length * ROW + 40;
  const span = 12; // ±12 points covers every long result with room to spare
  const mid = LABEL + (W - LABEL - 40) / 2;
  const scale = (W - LABEL - 40) / 2 / span;

  return (
    <div className="chart-scroll">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img"
           aria-label="Gap in percentage points between following each rule and buying on any day">
        {[-10, -5, 0, 5, 10].map((t) => (
          <g key={t}>
            <line x1={mid + t * scale} x2={mid + t * scale} y1={20} y2={H - 18}
                  stroke={t === 0 ? "var(--text-dim)" : "var(--panel-border)"}
                  strokeWidth="1" />
            <text x={mid + t * scale} y={14} fill="var(--text-faint)" fontSize="9"
                  textAnchor="middle" fontFamily="var(--mono)">
              {t > 0 ? `+${t}` : t}
            </text>
          </g>
        ))}

        {rows.map((r, i) => {
          const y = 24 + i * ROW;
          const w = Math.abs(r.liftPp) * scale;
          const x = r.liftPp >= 0 ? mid : mid - w;
          return (
            <g key={`${r.indicator}-${r.horizon}`}>
              <text x={LABEL - 8} y={y + 10} fill="var(--text-dim)" fontSize="10"
                    textAnchor="end" fontFamily="var(--mono)">
                {r.indicator} · {r.horizon}
              </text>
              <rect x={x} y={y + 2} width={Math.max(w, 1.5)} height={11} rx="2"
                    fill={r.liftPp >= 0 ? "var(--green)" : "var(--red)"}
                    opacity="0.75" />
              <text x={r.liftPp >= 0 ? x + w + 6 : x - 6} y={y + 11}
                    fill="var(--text-dim)" fontSize="9.5"
                    textAnchor={r.liftPp >= 0 ? "start" : "end"}
                    fontFamily="var(--mono)">
                {r.liftPp > 0 ? "+" : ""}{r.liftPp}
              </text>
            </g>
          );
        })}

        <text x={mid} y={H - 5} fill="var(--text-faint)" fontSize="9.5"
              textAnchor="middle" fontFamily="var(--mono)">
          percentage points better or worse than buying on any day
        </text>
      </svg>
    </div>
  );
}

export default function IndicatorStudy({ panel, id }) {
  if (!panel?.ok) return null;
  const rows = panel.rows || [];
  if (!rows.length) return null;

  const longs = rows.filter((r) => r.direction === "long");
  const shorts = rows.filter((r) => r.direction === "short");
  const survivors = longs.filter((r) => r.survives);
  const best = longs.reduce((a, b) => (a.pRaw <= b.pRaw ? a : b), longs[0]);
  const ordered = RULES.flatMap((name) =>
    longs.filter((r) => r.indicator === name));

  return (
    <section id={id} className="wide">
      <h2>Do the popular indicators work?</h2>

      <div className="explain">
        <b>What was tested.</b> Five rules that institutions and chart services
        cite constantly, run over {rows[0].signals > 0 ? "fifteen years" : ""} of
        daily prices for every company in this record. Each one is judged the
        same way the 200-day study judges gold: against <b>buying on any day at
        all</b> and holding the same length of time — not against sitting in
        cash, which would have made money on none of it.
      </div>

      <div className="finding">
        {survivors.length === 0
          ? `None of the five beats buying on any day. Not one of the ${longs.length} tests survives once you account for having run ${rows.length} of them.`
          : `${survivors.length} of ${longs.length} tests survive correction.`}{" "}
        The closest was {best.indicator} at {best.horizon}, {best.liftPp > 0 ? "+" : ""}
        {best.liftPp} points, which is still what you would expect to see by
        chance about {Math.round(best.pRaw * 100)} times in a hundred.
      </div>

      <GapChart rows={ordered} />

      <div className="whipsaw">
        The list of rules was fixed before any of them was run
        <span>
          Five indicators, three horizons, two directions — thirty tests. Run
          enough of them and one looks good by luck, so the list, the horizons
          and the correction were written down and dated in
          <code> docs/indicator-study-preregistration.md</code> before the first
          one executed. Every test is published here, including the boring ones.
        </span>
      </div>

      <details className="disc">
        <summary>Every test, including the control</summary>
        <div className="discbody" style={{ padding: 0 }}>
          <div className="caption">
            Following the rule — the question actually being asked
          </div>
          <table>
            <thead>
              <tr>
                <th>rule</th><th>held for</th><th>rule profited</th>
                <th>buying any day</th><th>gap</th><th>separate periods</th>
                <th>chance of this by luck</th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((r) => (
                <tr key={`${r.indicator}-${r.horizon}`}>
                  <td className="rowlabel">{r.indicator}</td>
                  <td>{r.horizon}</td>
                  <td>{r.winRate}%</td>
                  <td className="secondary">{r.holdRate}%</td>
                  <td className={r.liftPp >= 0 ? "good" : "warn"}>
                    {r.liftPp > 0 ? "+" : ""}{r.liftPp}pp
                  </td>
                  <td className="secondary">{r.independent}</td>
                  <td className="secondary">
                    {Math.round(r.pRaw * 100)} in 100
                    {r.survives ? "" : " — not enough"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="caption">
            Betting against the rule
            <em> — a control, and not a finding about these indicators</em>
          </div>
          <div className="short-table">
            <table>
              <thead>
                <tr>
                  <th>rule</th><th>held for</th><th>profited</th>
                  <th>buying any day</th><th>gap</th>
                </tr>
              </thead>
              <tbody>
                {RULES.flatMap((n) => shorts.filter((r) => r.indicator === n)).map((r) => (
                  <tr key={`s-${r.indicator}-${r.horizon}`}>
                    <td className="rowlabel">{r.indicator}</td>
                    <td>{r.horizon}</td>
                    <td>{r.winRate}%</td>
                    <td className="secondary">{r.holdRate}%</td>
                    <td className="warn">{r.liftPp}pp</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="legend">
            <p>
              Every one of those short rows is statistically overwhelming, and
              none of them tells you anything about these indicators.{" "}
              <b>Shorting anything over this period lost</b>, because shares
              rose: buying on any day and holding three months was profitable{" "}
              {longs[0].holdRate}% of the time, and twelve months{" "}
              {longs.find((r) => r.horizon === "12m")?.holdRate}%. They are here
              because a study that can find a real effect of that size, and finds
              nothing on the long side, has told you something about the long
              side.
            </p>
            <p>
              <b>separate periods</b> is the number that governs everything
              above. Names cross their averages together, because they move
              together — {rows[0].signals.toLocaleString("en-US")} signals for
              the first rule fall into just {rows[0].independent} non-overlapping
              three-month stretches of market. Testing against the larger number
              would call almost anything significant.
            </p>
          </div>
        </div>
      </details>

      <div className="foot">
        <code>indicator-study-1.0.0</code>. Not advice, and not an entry rule.
      </div>
    </section>
  );
}
