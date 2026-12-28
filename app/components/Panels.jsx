// The panels that render sealed figures from the snapshot.
//
// Every number here was computed and recorded before this app existed, on a
// machine that has the evidence store. Nothing in this file can produce one --
// there is no valuation, no decision, no conviction, and no fetch.
//
// The rules carried over from the local terminal, each of which a tidier
// component would drop:
//
//   - Every absence states its reason. There are no empty cells: a name that
//     sealed no contract is a row carrying its refusal, not a gap.
//   - A fraction keeps its denominator. "12 of 16 windows (~6 independent)"
//     never becomes "75%", because the denominator is the point.
//   - Zero resolved marks is not rendered as a tidy table of counts.

// Every ticker on the page is the same object. Click or focus one and the
// panels re-context — the brief calls this "the single highest-leverage thing
// Bloomberg does", and it costs almost nothing because the command bar already
// carries the context machinery.
import Link from "next/link";

export function Ticker({ symbol }) {
  // A link, everywhere. It used to be a button that swapped a panel in place;
  // everything about a name now lives on its own page.
  return (
    <Link href={`/co/${symbol}`} className="tick" title={`Open ${symbol}`}>
      {symbol}
    </Link>
  );
}

const verdictClass = (decision) =>
  ({ BUY: "v-buy", WAIT: "v-wait", AVOID: "v-avoid", REFUSED: "v-refused" }[decision] ||
  "v-none");

function Detail({ rows }) {
  if (!rows?.length) return null;
  return (
    <dl className="detail">
      {rows.map((r, i) => (
        <div key={i}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

// One line a reader can act on, in place of an arithmetic clause they cannot.
// The engine's refusal strings, in English. Applied wherever the text comes
// from: a refused name has no watch row, so its reason arrives on the
// watchlist row itself and never touches the monitor's fields. Translating in
// one place rather than one branch is what I got wrong the first time.
export function plainRefusal(text) {
  if (!text) return text;
  if (text.includes("conviction"))
    return "no price makes this one worth acting on — the case is too weak";
  if (text.includes("predates"))
    // Honest about the shape of the gap: the engine declined to judge this
    // name, and the table that records why was built afterwards. "No reason
    // was recorded" is true; saying nothing implies there was none.
    return "the engine declined to judge this one, before it kept a record of why";
  if (text.startsWith("no contract sealed"))
    return "never judged — no thesis was ever sealed for this one";
  return text;
}

function plainDistance(row, w) {
  if (!w) return plainRefusal(row.summary);
  if (w.mustFallPct != null) {
    // With the prices, because a percentage on its own is the one thing a
    // reader cannot act on: "must fall 51%" never says 315.34 or 153.04.
    const n = (v) => v.toLocaleString("en-US", { minimumFractionDigits: 2,
                                                 maximumFractionDigits: 2 });
    if (w.price != null && w.triggerPrice != null) {
      return `${n(w.price)} today; worth acting on below ${n(w.triggerPrice)}` +
             ` — a ${Math.round(w.mustFallPct)}% fall`;
    }
    return `must fall ${Math.round(w.mustFallPct)}% before this thesis is worth acting on`;
  }
  if (w.refusedBecause) {
    const plain = plainRefusal(w.refusedBecause);
    // Unrecognised reasons keep the monitor's own first sentence.
    return plain === w.refusedBecause ? w.refusedBecause.split(".")[0] + "." : plain;
  }
  if (row.decision === "REFUSED")
    return "never judged — the evidence was too thin to seal a thesis";
  return plainRefusal(row.summary);
}

function Failed({ title, error }) {
  return (
    <section>
      <h2>{title}</h2>
      <div className="unavailable">
        this panel could not be built when the snapshot was made — {error}
        <div className="sub" style={{ marginTop: 6 }}>
          It is missing from this page rather than wrong on it. A failure to
          render, not a finding about any company.
        </div>
      </div>
    </section>
  );
}

export function Watchlist({ panel, watch, onOpen, id }) {
  // "How far is anything from mattering?" — the question the front page could
  // not answer. The monitor has computed this every day since it was written.
  const distance = Object.fromEntries(
    (watch?.rows || []).map((w) => [w.ticker, w])
  );
  if (!panel.ok) return <Failed title="Watchlist" error={panel.error} />;
  if (!panel.rows.length) {
    return (
      <section>
        <h2>Watchlist</h2>
        <div className="unavailable">
          no names — the watchlist is empty and no contracts are sealed in this
          cohort
        </div>
      </section>
    );
  }

  // 45 rows, of which 25 said nothing specific to the row: 7 byte-identical
  // REFUSED lines and 18 repeating "no price makes this one worth acting on".
  // The table was 3,156px -- over half the page -- and the twenty names that
  // can actually move were buried among them.
  const watchable = panel.rows.filter((r) => distance[r.ticker]?.mustFallPct != null);
  const tooWeak = panel.rows.filter(
    (r) => r.decision !== "REFUSED" && distance[r.ticker]?.mustFallPct == null);
  const refused = panel.rows.filter((r) => r.decision === "REFUSED");

  return (
    <section id={id} className="wide">
      <h2>Every company the engine has looked at</h2>

      {/* The table answers "which one"; this answers "so what". */}
      <div className="finding">
        {(() => {
          const judged = panel.rows.filter((r) => r.decision !== "REFUSED");
          const act = judged.filter((r) => r.conviction >= 40);
          const refused = panel.rows.length - judged.length;
          return `${judged.length} companies have a sealed thesis; ${refused} were refused before one could be written. Listed below are the ${watchable.length} whose price could still make them matter. ${
            act.length === 0
              ? "None is worth acting on today, and none is close."
              : `${act.length} ${act.length === 1 ? "is" : "are"} strong enough to act on if the price falls far enough.`
          } Click any company for the evidence behind its verdict.`;
        })()}
      </div>

      <table>
        <thead>
          <tr>
            <th>company</th>
            <th style={{ textAlign: "left" }}>verdict</th>
            <th>how strong the case is</th>
            <th>price now</th>
            <th style={{ textAlign: "left" }}>what would have to happen</th>
          </tr>
        </thead>
        <tbody>
          {watchable.map((row) => (
            <tr key={row.ticker}>
              <td><Ticker symbol={row.ticker} onOpen={onOpen} /></td>
              <td style={{ textAlign: "left" }}>
                <span className={`verdict ${verdictClass(row.decision)}`}>
                  {row.decision}
                </span>
              </td>
              <td>{row.conviction}</td>
              <td>
                {distance[row.ticker]?.price != null
                  ? distance[row.ticker].price.toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    })
                  : row.sealedPrice == null
                  ? "—"
                  : row.sealedPrice.toLocaleString("en-US", {
                      maximumFractionDigits: 2,
                    })}
              </td>
              <td className="clause">
                <details>
                  {/* The plain answer first; the sealed arithmetic behind it. */}
                  <summary>{plainDistance(row, distance[row.ticker])}</summary>
                  <Detail
                    rows={[
                      { label: "overvaluation, in full", value: row.summary },
                      ...(row.detail || []),
                    ]}
                  />
                </details>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {tooWeak.length > 0 && (
        <details className="rollup">
          <summary>
            {tooWeak.length} sealed, but no price makes them worth acting on —
            the case is too weak, and only better evidence would change that
          </summary>
          <div className="rollup-body">
            {tooWeak.map((r) => (
              <Ticker key={r.ticker} symbol={r.ticker} onOpen={onOpen} />
            ))}
          </div>
        </details>
      )}

      {refused.length > 0 && (
        <details className="rollup">
          <summary>
            {refused.length} the engine declined to judge — no thesis was sealed
          </summary>
          <div className="rollup-body">
            {refused.map((r) => (
              <Ticker key={r.ticker} symbol={r.ticker} onOpen={onOpen} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

// "27 Sep 2026", from an ISO date, without a timezone shifting the day.
function day(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${names[m - 1]} ${y}`;
}

// A difference of two returns, in percentage points, said in words. Under half
// a tenth of a point is "level with": the recorded figures are not that exact.
function versus(diff, what) {
  const pts = Math.abs(diff * 100);
  if (pts < 0.05) return `level with ${what}`;
  const n = pts.toFixed(1);
  return `${n} ${n === "1.0" ? "point" : "points"} ${diff > 0 ? "better" : "worse"} than ${what}`;
}

// The graded decisions, one sentence each. Every number is a subtraction of
// two recorded returns; the page computes nothing else.
//
// The test is the one fixed on 7 September, before any result existed
// (docs/threshold-prospective-v2.md): did the company beat its *sector*? The
// market is shown beside it as context. What the call itself was is shown too,
// but whether an AVOID or a WAIT was "right" is not something that document
// defines, so the page does not grade the call -- it says what happened.
function Grades({ rows }) {
  const scored = rows.filter((m) => m.subjectReturn != null && m.sectorReturn != null);
  const other = rows.filter((m) => m.subjectReturn == null || m.sectorReturn == null);
  const beatSector = scored.filter((m) => m.subjectReturn > m.sectorReturn).length;
  const beatMarket = scored.filter(
    (m) => m.marketReturn != null && m.subjectReturn > m.marketReturn).length;
  // The call counts, from the verdict the export carries. Computed there, by
  // one rule (core/evaluation/judgement.py), never re-derived here.
  const judged = scored.reduce(
    (a, m) => (m.callVerdict ? { ...a, judged: a.judged + 1, [m.callVerdict]: a[m.callVerdict] + 1 } : a),
    { judged: 0, right: 0, wrong: 0, tie: 0 });
  const betaJudged = scored.reduce(
    (a, m) => (m.betaAdjusted && m.betaAdjusted.verdict
      ? { judged: a.judged + 1,
          right: a.right + (m.betaAdjusted.verdict === "right" ? 1 : 0),
          noise: a.noise + (m.betaAdjusted.withinNoise ? 1 : 0) }
      : a),
    { judged: 0, right: 0, noise: 0 });

  return (
    <div>
      <div className="caption">Graded</div>
      {scored.length > 0 && (
        <div className="grades-sum">
          {/* Two counts, side by side, never pooled and never one in place of
              the other (threshold §8). They answer different questions, and
              for an engine that mostly says AVOID they move in opposite
              directions: a name that beat its sector is a good month for the
              company and a call we got wrong. */}
          <p>
            <b>{judged.right} of {judged.judged}</b>{" "}
            {judged.judged === 1 ? "call was" : "calls were"} right — was the
            decision correct? Only BUY and AVOID are judged; a WAIT says "don't
            act yet", so it is measured and left unjudged.
            {judged.tie > 0 && ` ${judged.tie} finished level, right for nobody.`}
          </p>
          <p>
            <b>{beatSector} of {scored.length}</b> beat their sector — how the
            companies did. <b>{beatMarket} of {scored.length}</b> beat the market
            (SPY), shown for context.
          </p>
          {/* Said here rather than left for a reader to assume, because it is
              the opposite of the intuition: most stocks trail their sector, so
              an AVOID is right more often than not by doing nothing. */}
          <p className="sub">
            Being right more than half the time is <em>below</em> chance for
            this engine: most companies trail their sector, so an AVOID is
            right about 57% of the time by saying nothing. The bar, fixed
            before any of this resolved, is 18 of 23.
          </p>
          {betaJudged.judged > 0 && (
            <p className="sub">
              Net of market risk, {betaJudged.right} of {betaJudged.judged} judged
              calls were right, and {betaJudged.noise} of {betaJudged.judged} moves
              were too small to tell from the stock's own noise. Shown for
              context; the count above is the one fixed in advance.
            </p>
          )}
        </div>
      )}
      <ul className="grades">
        {scored.map((m, i) => {
          const won = m.subjectReturn > m.sectorReturn;
          const move = m.subjectReturn * 100;
          return (
            <li key={`s${i}`} className="grade">
              <div className="grade-head">
                <Ticker symbol={m.ticker} />
                {m.decision && (
                  <span className={`vchip ${verdictClass(m.decision)}`}>
                    we said {m.decision}
                  </span>
                )}
                <span className={won ? "grade-tag up" : "grade-tag down"}>
                  {won ? "▲ beat its sector" : "▼ trailed its sector"}
                </span>
              </div>
              <p className="grade-line">
                {Math.abs(move) < 0.05
                  ? "Ended flat"
                  : `${move > 0 ? "Rose" : "Fell"} ${Math.abs(move).toFixed(1)}%`}{" "}
                over the {m.windowDays} days to {day(m.dueDate)}, dividends
                included. That is {versus(m.subjectReturn - m.sectorReturn,
                  `its sector (${m.sectorSymbol || "sector fund"})`)}
                {m.marketReturn != null &&
                  ` and ${versus(m.subjectReturn - m.marketReturn,
                    `the market (${m.marketSymbol || "SPY"})`)}`}.
              </p>
              {/* Said beside the figure, as docs/benchmark-map.md promised:
                  the record's current map disagrees with the sector fund this
                  contract sealed. Computed from the contract's own record of
                  how the fund was chosen, never from a list of names. */}
              {m.sectorNote && <p className="grade-note">{m.sectorNote}</p>}
              {/* The verdict on the call, which is not the verdict on the
                  company. Its words say which one this is. */}
              <p className={`grade-call ${m.callVerdict || "unjudged"}`}>
                {m.callVerdict === "right" && `Our ${m.decision} call was right.`}
                {m.callVerdict === "wrong" && `Our ${m.decision} call was wrong.`}
                {m.callVerdict === "tie" &&
                  `It finished level with its sector, so our ${m.decision} call was neither.`}
                {!m.callVerdict &&
                  (m.decision === "WAIT"
                    ? "A WAIT is not a call to be right or wrong about — it says don't act yet. Measured, not judged."
                    : "Not a judged call.")}
              </p>
              {/* Beside the verdict, never in place of it: the same return
                  with the market's share taken out at the beta the stock had
                  before the decision (core/evaluation/beta_adjusted.py). */}
              {m.betaAdjusted && m.betaAdjusted.beta != null && (
                <p className="grade-beta">
                  Net of market risk (beta {m.betaAdjusted.beta.toFixed(2)},
                  measured before the decision):{" "}
                  {`${m.betaAdjusted.excess >= 0 ? "+" : "−"}${Math.abs(m.betaAdjusted.excess * 100).toFixed(1)}%`}
                  {m.betaAdjusted.withinNoise
                    ? `, inside the ±${(m.betaAdjusted.band * 100).toFixed(1)}% this stock moves by itself in ${m.windowDays} days — too small to read anything into.`
                    : `, beyond the ±${(m.betaAdjusted.band * 100).toFixed(1)}% this stock moves by itself in ${m.windowDays} days.`}
                  {m.betaAdjusted.verdict &&
                    ` On this view the ${m.decision} was ${m.betaAdjusted.verdict}.`}
                </p>
              )}
            </li>
          );
        })}
        {other.map((m, i) => (
          <li key={`o${i}`} className="grade">
            <div className="grade-head">
              <Ticker symbol={m.ticker} />
              <span className="grade-tag">could not be graded</span>
            </div>
            <p className="grade-line">
              Its {m.windowDays}-day check, due {day(m.dueDate)}, can never
              produce an honest number. {m.attempted}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TrackRecord({ panel, id }) {
  if (!panel.ok) return <Failed title="Track record" error={panel.error} />;
  const r = panel.rows[0];
  if (!r) return <Failed title="Track record" error="no cohort in the snapshot" />;

  const scored = r.resolved?.length || 0;
  // `marks` is the whole summary by state -- pending *and* scored -- so adding
  // the resolved count again double-counts them. It read "7 of 197" beside a
  // headline saying "7 of 190", and could not have been seen until something
  // resolved, which is the one case it was written for.
  const total = Object.values(r.marks || {}).reduce((a, b) => a + b, 0);
  const schedule = r.schedule || [];
  const biggest = Math.max(1, ...schedule.map((e) => e.count));

  return (
    <section id={id} className="wide">
      <h2>Track record — the forward clock</h2>

      {/* This panel was 157px, the smallest on a page whose largest was a list
          of companies that had done nothing. It is the only thing here that
          will ever say whether the engine's judgement is worth anything, and it
          looked like a footnote. */}
      <div className="clock">
        <div className="clock-state">
          <div className="clock-count">
            <b>{scored}</b>
            <span>of {total} checks done</span>
          </div>
          {/* Not a footnote. Until a mark resolves this record establishes
              nothing, and a neat row of counts would imply otherwise. */}
          <p className="clock-headline">{r.headline}</p>
          <p className="sub">
            {r.cases} decisions, each written down and locked before anyone knew
            what would happen, the earliest on {r.started}. Every one gets
            checked against the market on fixed dates.
            {r.otherCohorts.length > 0 &&
              " An older set of decisions is kept separately and never mixed in" +
              " with these, because they were made by a different version of" +
              " the engine."}
          </p>
        </div>

        {schedule.length > 0 && (
          <div className="clock-next">
            <div className="caption">What happens next</div>
            <ol className="stations">
              {schedule.slice(0, 5).map((e, i) => (
                <li key={e.date} className={i === 0 ? "station now" : "station"}>
                  <span className="station-when">
                    {e.inDays === 0 ? "today" : `in ${e.inDays} days`}
                  </span>
                  <span className="station-bar">
                    <span style={{ width: `${(e.count / biggest) * 100}%` }} />
                  </span>
                  <span className="station-n">{e.count}</span>
                  <span className="station-date">{e.date}</span>
                </li>
              ))}
            </ol>
            {schedule.length > 5 && (
              <p className="sub">
                and {schedule.length - 5} more dates through{" "}
                {schedule[schedule.length - 1].date.slice(0, 4)}, covering{" "}
                {schedule.slice(5).reduce((n, e) => n + e.count, 0)} more checks.
                Every date was fixed when the decision was made and none of them
                can be moved — which is what stops a bad result being quietly
                given more time.
              </p>
            )}
          </div>
        )}
      </div>

      {r.resolved.length > 0 && <Grades rows={r.resolved} />}

      {r.overdue.length > 0 && (
        <div>
          <div className="caption">Due, not graded yet</div>
          <ul className="grades">
            {r.overdue.map((m, i) => (
              <li key={i} className="grade">
                <div className="grade-head">
                  <Ticker symbol={m.ticker} />
                  {m.decision && (
                    <span className={`vchip ${verdictClass(m.decision)}`}>
                      we said {m.decision}
                    </span>
                  )}
                </div>
                {/* `pending` splits in two: nobody looked, versus looked and
                    blocked. Same status, different facts. */}
                <p className="grade-line">
                  {m.state === "BLOCKED"
                    ? `Its ${m.windowDays}-day check was due ${day(m.dueDate)}. It is waiting for the closing prices after that date, which arrive with the next evening's run.`
                    : `Its ${m.windowDays}-day check was due ${day(m.dueDate)} and has not been looked at yet.`}
                  {m.attempted && <span className="vis-note"> {m.attempted}</span>}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function WhatChanged({ panel, onOpen, id }) {
  if (!panel.ok) return <Failed title="What changed" error={panel.error} />;

  const rows = panel.rows || [];
  const triggers = rows.filter((r) => r.what.includes("PRICE REACHED ITS TRIGGER"));
  const filings = rows.filter((r) => r.what.includes("filed since seal"));
  const unresolved = rows.filter((r) => r.what.includes("unresolved"));
  // Fourteen rows carried this identical sentence, half the panel, saying the
  // same thing fourteen times. It is one fact about fourteen names, not
  // fourteen facts.
  const tooWeak = rows.filter((r) => r.what.includes("not watchable"));
  const events = [...triggers, ...filings, ...unresolved];

  return (
    <section id={id}>
      <h2>What changed since the theses were sealed</h2>

      <div className="finding">
        {events.length === 0
          ? "Nothing reached a price worth acting on and nothing was filed."
          : `${triggers.length} name(s) reached a price worth looking at again${
              filings.length ? `, and ${filings.length} filed something new` : ""
            }.`}
      </div>

      {events.map((line, i) => (
        <div className="line" key={i}>
          <span>
            {line.ticker && line.ticker !== "--" ? (
              <Ticker symbol={line.ticker} onOpen={onOpen} />
            ) : (
              " "
            )}
          </span>
          <span>
            <span
              className={line.what.includes("PRICE REACHED") ? "headline" : "sub"}
            >
              {line.headline || line.what}
            </span>
            {line.headline && line.headline !== line.what && (
              <details className="why">
                <summary>why</summary>
                <div className="sub">{line.what}</div>
              </details>
            )}
          </span>
        </div>
      ))}

      {tooWeak.length > 0 && (
        <details className="rollup">
          <summary>
            {tooWeak.length} more are too weak to act on at any price — nothing
            about them changed
          </summary>
          <div className="rollup-body">
            {tooWeak.map((r) => (
              <Ticker key={r.ticker} symbol={r.ticker} onOpen={onOpen} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

export function Earnings({ panel, onOpen, id }) {
  if (!panel.ok) return <Failed title="Earnings" error={panel.error} />;

  const rows = panel.rows || [];
  const reported = rows.filter((l) => !l.last_report.startsWith("no "));
  // Thirty-one of thirty-eight rows read "nothing in the last four weeks":
  // 2.7 screens of scrolling to convey seven facts.
  const silent = rows.filter((l) => l.last_report.startsWith("no "));

  return (
    <section id={id}>
      <h2>Results filed recently</h2>

      <div className="finding">
        {reported.length === 0
          ? "None of these companies has filed results in the last four weeks."
          : `${reported.length} of ${rows.length} filed results in the last four weeks.`}{" "}
        We cannot tell you when the next ones are due — the SEC records what was
        filed, not what is scheduled.
      </div>

      {reported.map((line, i) => (
        <div className="line" key={i}>
          <span>
            <Ticker symbol={line.ticker} onOpen={onOpen} />
          </span>
          <span className="sub">
            {line.last_report}
            {line.note && !line.note.includes("unknown") && (
              <span className="faint"> · {line.note}</span>
            )}
          </span>
        </div>
      ))}

      {silent.length > 0 && (
        <details className="rollup">
          <summary>{silent.length} filed nothing in the last four weeks</summary>
          <div className="rollup-body">
            {silent.map((r) => (
              <Ticker key={r.ticker} symbol={r.ticker} onOpen={onOpen} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
