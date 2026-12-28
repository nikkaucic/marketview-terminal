import Link from "next/link";
import PriceChart from "@/app/components/PriceChart";
// The Decision screen. The thing Bloomberg never gives you.
//
// Built to the reading contract, which is the rule the whole interface is
// judged against:
//
//   1. VERDICT  — one line, under two seconds, <= 15 words.
//   2. REASONS  — three to five bullets, each <= 12 words, each with a number.
//   3. WHY      — evidence, dissent, provenance. Collapsed. Opens in place.
//
// Two rules from the blueprint that shape the layout rather than decorate it:
//
//   - **The bear case is never a tab.** The scenario table sits in the same
//     viewport as the verdict, with the bear row present and weighted. If the
//     counterargument needs a click, the design has failed "evidence before
//     narrative".
//   - **Confidence and upside are separate channels.** An 80/100 conviction
//     with a -71% valuation gap must never read as a buy. Conviction is a
//     neutral figure; the verdict carries the colour.
//
// NO ACTION and AVOID render with the same confidence as BUY. A system that
// makes "nothing to do here" look like a failed query has taught the user to
// distrust its refusals.

const cls = (d) =>
  ({ BUY: "v-buy", WAIT: "v-wait", HOLD: "v-wait", AVOID: "v-avoid",
     SELL: "v-avoid", REDUCE: "v-avoid", NO_ACTION: "v-none" }[d] || "v-none");

const money = (v) =>
  v == null ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const pct = (v, d = 1) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(d)}%`);

// Layer 2. Each bullet carries a number, is under twelve words, and is derived
// rather than written — a hand-authored bullet is a paragraph waiting to grow.
/**
 * What the decision means, in sentences, before any of the machinery.
 *
 * These five lines used to read:
 *
 *     3 of 16 windows (~6 independent) below today
 *     Base case +20% at 37% weight
 *     Bear -52%, 19% -- sizing floor
 *     Conviction 50/100 (moderate), 5 invalidation triggers
 *     6 stated unknown(s) cap conviction
 *
 * Every one of those is true and none of them says what to do about it. They
 * are the quantities the engine computed, in the engine's words, in the order
 * it computed them. A reader wanting to know whether to buy PepsiCo has to
 * translate five pieces of jargon and then do the arithmetic that connects
 * them -- which is the arithmetic the engine already did.
 *
 * The numbers do not change here. What changes is that each one is attached to
 * the decision it drives: the gain, the loss, why the position is that size,
 * how sure the engine is, and what would change its mind.
 */
function plainSummary(d, size) {
  const base = d.scenarios?.find((s) => s.name === "base");
  const bear = d.scenarios?.find((s) => s.name === "bear");
  const out = [];

  // A negative "base case" is a loss, and calling it a gain because the field is
  // named `returnPct` puts "you make about -69%" on the screen. Caterpillar's
  // base case is -69%.
  const move = (v) => `${Math.abs(v).toFixed(0)}%`;
  const verb = (v) => (v >= 0 ? "you make about" : "you lose about");

  if (base?.returnPct != null && bear?.returnPct != null) {
    out.push({
      lead: "If it goes as expected",
      body: (
        <>
          {verb(base.returnPct)} <b>{move(base.returnPct)}</b> over{" "}
          {Math.round((d.horizonDays || 365) / 365)} year
          {d.horizonDays > 550 ? "s" : ""}. The engine puts{" "}
          {(base.probability * 100).toFixed(0)}% odds on that.
        </>
      ),
    });
    out.push({
      lead: "If it goes wrong",
      body: (
        <>
          you lose about <b>{move(bear.returnPct)}</b>, and it puts{" "}
          {(bear.probability * 100).toFixed(0)}% odds on that.
        </>
      ),
    });
  }

  // The sizing exists on every contract, and only means anything on a BUY.
  // Printed unconditionally it read "So it would buy a little -- 1.53% of a
  // portfolio" on a decision whose verdict is AVOID, which is the one sentence
  // this screen must never produce.
  if (d.decision === "BUY" && size?.targetPct != null) {
    out.push({
      lead: "So it would buy a little",
      body: (
        <>
          <b>{size.targetPct}%</b> of a portfolio, never more than {size.maxPct}%.
          That size is chosen so the bad case above costs you about 1.5% of
          everything you own, rather than {bear ? move(bear.returnPct) : "the full loss"}.
        </>
      ),
    });
  } else {
    out.push({
      lead: "What it would do",
      body:
        d.decision === "AVOID" ? (
          <>
            <b>Nothing.</b> At this price the engine would not buy it. The
            position size on the contract below is what it <em>would</em> have
            been, not a recommendation.
          </>
        ) : (
          <>
            <b>Wait.</b> The case is not strong enough to act on yet. What would
            change that is better evidence, not a lower price.
          </>
        ),
    });
  }

  out.push({
    lead: "How sure it is",
    body: (
      <>
        <b>{d.conviction} out of 100</b> — {d.convictionBand}.{" "}
        {d.statedUnknowns.length > 0 && (
          <>
            {d.statedUnknowns.length} things it could not check held that number
            down.{" "}
          </>
        )}
        {d.invalidations.length} specific things would prove it wrong; they are
        listed below, and they are what to watch rather than the price.
      </>
    ),
  });

  if (d.overvaluation?.summary) {
    // "3 of 16 windows below today" -- the 13 that price it *above* today are
    // the reader's question, and the sentence was reporting the complement.
    const m = d.overvaluation.full?.match(/^(\d+) of (\d+) windows/);
    const gap = d.overvaluation.full?.match(/expected valuation gap ([+-][\d.]+)%/);
    if (m) {
      const below = Number(m[1]);
      const total = Number(m[2]);
      const above = total - below;
      const avg = gap ? Number(gap[1]) : null;
      out.push({
        lead: "Against its own history",
        body:
          above === 0 ? (
            <>
              <b>Every one</b> of the last {total} three-year stretches would
              price it below today
              {avg != null ? <>, about {Math.abs(avg).toFixed(0)}% below</> : null}.
              On its own past, it looks expensive.
            </>
          ) : (
            <>
              <b>{above} of the last {total}</b> three-year stretches would price
              it above today
              {avg != null ? (
                <>
                  , {avg >= 0 ? "about " : "though on average "}
                  {Math.abs(avg).toFixed(0)}% {avg >= 0 ? "above" : "below"} on
                  average
                </>
              ) : null}
              . The other {below} would price it below.
            </>
          ),
      });
    }
  }

  return out;
}

/**
 * A titled block. Open unless it is folded on purpose.
 *
 * Six sections of this screen were behind clicks: the five things that would
 * prove the thesis wrong, the six the engine could not establish, the
 * conviction arithmetic, the sizing rule, the provenance and the full
 * overvaluation text. Each is a *different* fact, and a reader deciding whether
 * to act on a BUY should not have to guess which folds are worth opening.
 *
 * Repetition still folds -- thirty-one rows of "nothing filed" on the front page
 * are one fact, not thirty-one, and opening them buys nothing but scrolling.
 * Substance does not. That is the distinction, and `folded` marks the exceptions
 * rather than the rule.
 */
function Disclosure({ title, count, children, tone, folded }) {
  if (folded) {
    return (
      <details className={`disc ${tone || ""}`}>
        <summary>
          {title}
          {count != null && <span className="badge">{count}</span>}
        </summary>
        <div className="discbody">{children}</div>
      </details>
    );
  }
  return (
    <section className={`open ${tone || ""}`}>
      <div className="openhead">
        {title}
        {count != null && <span className="badge">{count}</span>}
      </div>
      <div className="discbody">{children}</div>
    </section>
  );
}


/**
 * Where the three cases sit against today's price, and how much weight each
 * carries.
 *
 * As a table -- "bear 19% 66.67 -52%" -- the reader does the geometry: how far
 * below today is 66.67, and how much of the distribution sits down there. The
 * two facts that matter are *where* each case lands and *how likely* it is, and
 * both are positional, so a picture says them and a table asks for them.
 *
 * A price axis, today marked on it, and a stem per case whose height is its
 * probability. Bear left of today and bull right is not a convention imposed on
 * the data -- it is where the numbers put them.
 */
function ScenarioChart({ scenarios, reference }) {
  if (!scenarios?.length || !reference) return null;

  const W = 620, H = 132, PAD = 30, FLOOR = H - 30;
  const prices = [...scenarios.map((s) => s.targetPrice), reference];
  const lo = Math.min(...prices), hi = Math.max(...prices);
  const span = hi - lo || 1;
  // A tenth of the span of padding, so the outermost label has room inside the
  // viewBox rather than hanging off it.
  const x = (v) => PAD + ((v - lo + span * 0.08) / (span * 1.16)) * (W - PAD * 2);
  const maxP = Math.max(...scenarios.map((s) => s.probability));

  const colour = (n) =>
    n === "bear" ? "var(--red)" : n === "bull" ? "var(--green)" : "var(--blue)";

  return (
    <figure className="scen">
      <div className="chart-scroll">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img"
             aria-label={`Scenario target prices against today's ${reference.toFixed(2)}, each weighted by probability`}>
          <line x1={PAD} x2={W - PAD} y1={FLOOR} y2={FLOOR}
                stroke="var(--panel-border)" strokeWidth="1" />

          {/* Today. Everything on this chart is a distance from here. */}
          <line x1={x(reference)} x2={x(reference)} y1={20} y2={FLOOR}
                stroke="var(--text-dim)" strokeWidth="1" strokeDasharray="3 3" />
          <text x={x(reference)} y={H - 8} fill="var(--text)" fontSize="10"
                textAnchor="middle" fontFamily="var(--mono)">
            today {reference.toFixed(2)}
          </text>

          {scenarios.map((s) => {
            const stem = 12 + (s.probability / maxP) * (FLOOR - 44);
            const cx = x(s.targetPrice);
            const anchor = cx < PAD + 46 ? "start" : cx > W - PAD - 46 ? "end" : "middle";
            return (
              <g key={s.name}>
                <line x1={cx} x2={cx} y1={FLOOR} y2={FLOOR - stem}
                      stroke={colour(s.name)} strokeWidth="2" opacity="0.85" />
                <circle cx={cx} cy={FLOOR - stem} r="4.5" fill={colour(s.name)}
                        stroke="var(--panel)" strokeWidth="2" />
                <text x={cx} y={FLOOR - stem - 16} fill="var(--text)" fontSize="10.5"
                      textAnchor={anchor} fontFamily="var(--mono)">
                  {s.name} {(s.probability * 100).toFixed(0)}%
                </text>
                <text x={cx} y={FLOOR - stem - 5} fill="var(--text-dim)" fontSize="9.5"
                      textAnchor={anchor} fontFamily="var(--mono)">
                  {/* `returnPct` is already in percent units -- the table
                      beside this renders it through `pct()` unscaled. Times a
                      hundred again read "-5156%". */}
                  {s.targetPrice.toFixed(2)} · {s.returnPct >= 0 ? "+" : ""}
                  {s.returnPct.toFixed(0)}%
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="sub">
        Stem height is the weight the case carries. The bear is drawn like the
        others because it decides the position size, and a distribution shown
        only where it is pleasant is not a distribution.
      </figcaption>
    </figure>
  );
}


/**
 * `convictionDetail.components` is a string, not an object.
 *
 * The screen called `Object.entries` on it, which on a string returns
 * index/character pairs -- so "how the conviction was computed" rendered as a
 * numbered list of two hundred and twenty single characters. It was folded
 * behind a click, which is presumably why nobody had seen it.
 *
 * Parsed instead into what it actually is: five weighted components and a
 * penalty list that together produce the score printed at the top of the
 * screen. Showing the arithmetic is the point of the section, and it
 * reconciles -- 0.6229 x 100 less 12.75 of penalties is 49.5, and the contract
 * says 50.
 */
function parseConviction(raw) {
  if (!raw) return { fields: [], weights: {} };
  if (typeof raw === "object") {
    const { weights = {}, ...rest } = raw;
    return { fields: Object.entries(rest), weights };
  }
  const m = raw.match(/weights=(\{[^}]*\})/);
  const weights = {};
  if (m) {
    for (const w of m[1].matchAll(/'([\w_]+)':\s*([\d.]+)/g)) {
      weights[w[1]] = Number(w[2]);
    }
  }
  const head = m ? raw.slice(0, m.index) : raw;
  const fields = [...head.matchAll(/([\w_]+)=([-\d.eE+]+)/g)].map((f) => [
    f[1],
    Number(f[2]),
  ]);
  return { fields, weights };
}


/** The score, worked. Every row is a number the reader can check. */
function ConvictionWorking({ detail, score }) {
  const { fields, weights } = parseConviction(detail.components);
  const penalties = Object.entries(detail.penalties || {});
  const subtotal = fields.reduce((n, [k, v]) => n + v * (weights[k] ?? 0), 0) * 100;
  const deducted = penalties.reduce((n, [, v]) => n + v, 0);
  // A cap binds *before* the penalties, not after. Caterpillar's components
  // come to 92.5, its cap is 40 and its penalties 19.2, and the sealed score is
  // 21 -- which is 40 - 19.2, not min(92.5 - 19.2, 40). Three of thirty-eight
  // decisions are capped, and a derivation that applied the cap last missed all
  // three by more than fifty points.
  const caps = (detail.capsApplied || [])
    .map((c) => Number((String(c).match(/capped at (\d+(?:\.\d+)?)/) || [])[1]))
    .filter((n) => Number.isFinite(n));
  const cap = caps.length ? Math.min(...caps) : null;
  const capped = cap == null ? subtotal : Math.min(subtotal, cap);
  const computed = capped - deducted;
  // If the working does not reach the sealed number, say so. A derivation that
  // quietly disagrees with the figure beside it is worse than none.
  const reconciles = Math.abs(computed - score) < 1.5;

  return (
    <>
      <table className="working">
        <thead>
          <tr>
            <th>component</th><th>value</th><th>weight</th><th>contributes</th>
          </tr>
        </thead>
        <tbody>
          {fields.map(([k, v]) => (
            <tr key={k}>
              <td className="rowlabel">{k.replace(/_/g, " ")}</td>
              <td>{v.toFixed(3)}</td>
              <td className="secondary">{(weights[k] ?? 0).toFixed(2)}</td>
              <td>{(v * (weights[k] ?? 0) * 100).toFixed(1)}</td>
            </tr>
          ))}
          <tr className="subtotal">
            <td className="rowlabel">weighted total</td>
            <td colSpan="2" />
            <td>{subtotal.toFixed(1)}</td>
          </tr>
          {cap != null && (
            <tr>
              <td className="rowlabel">capped at {cap}</td>
              <td colSpan="2" className="secondary">
                {detail.capsApplied[0]}
              </td>
              <td className="warn">{capped.toFixed(1)}</td>
            </tr>
          )}
          {penalties.map(([k, v]) => (
            <tr key={k}>
              <td className="rowlabel">{k.replace(/_/g, " ")}</td>
              <td colSpan="2" className="secondary">penalty</td>
              <td className="warn">−{Number(v).toFixed(2)}</td>
            </tr>
          ))}
          <tr className="subtotal">
            <td className="rowlabel">conviction</td>
            <td colSpan="2" className="secondary">
              {reconciles ? "" : "does not reconcile with the sealed score"}
            </td>
            <td className={reconciles ? "good" : "warn"}>{computed.toFixed(1)}</td>
          </tr>
        </tbody>
      </table>
      <div className="kv">
        <div><dt>caps applied</dt><dd>{detail.capsApplied?.length ? detail.capsApplied.join(", ") : "none"}</dd></div>
        <div><dt>model</dt><dd>{detail.modelVersion}</dd></div>
      </div>
    </>
  );
}


/**
 * Where this company sits on the five popular rules, and what each has been
 * worth.
 *
 * Every other terminal shows the signal. This shows the signal beside the
 * measured value of following it, which the pre-registered study puts at
 * nothing: none of the five beat buying on any day, at any horizon, across
 * fifteen years and thirty-nine names.
 *
 * That is the point of the panel. A reader who sees "the 200-day cross fired"
 * and nothing else will read it as a reason. Seeing it beside "+3.8 points,
 * which is what luck looks like about half the time" is the same fact with its
 * weight attached.
 *
 * Per name, and per section 7 of the pre-registration, these carry no
 * significance claim of their own: twenty independent observations cannot
 * support one. The pooled figure beside them is the claim.
 */
function IndicatorContext({ state, study }) {
  if (!state?.length) return null;
  const pooled = Object.fromEntries(
    (study?.rows || [])
      .filter((r) => r.direction === "long" && r.horizon === "3m")
      .map((r) => [r.indicator, r]));

  const chance = (p) => {
    const times = Math.round(p * 100);
    return times >= 95 ? "essentially always" : `about ${times} times in a hundred`;
  };

  return (
    <Disclosure title="What the popular chart rules say" count={state.length}>
      <div className="rules">
        {state.map((s) => {
          const p = pooled[s.indicator];
          return (
            <div className="rule" key={s.indicator}>
              <div className="rule-head">
                <span className={s.holdsNow ? "on" : "off"}>
                  {s.holdsNow ? "ON" : "off"}
                </span>
                <b>{s.indicator}</b>
                <span className="faint">
                  {s.lastFired ? `last fired ${s.lastFired}` : "never fired"}
                </span>
              </div>
              {p && (
                <div className="rule-worth">
                  Across 39 names and fifteen years, following this was worth{" "}
                  <b className={p.liftPp >= 0 ? "good" : "warn"}>
                    {p.liftPp > 0 ? "+" : ""}{p.liftPp} points
                  </b>{" "}
                  against buying on any day — a gap you would see by chance{" "}
                  {chance(p.pRaw)}. It is not evidence of anything.
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="sub" style={{ margin: "8px 0 0" }}>
        Shown because these rules are widely followed, not because they work.
        The study behind the figures is <Link href="/more#studies">under More</Link>.
      </p>
    </Disclosure>
  );
}

export default function Decision({ d, watch, study }) {
  if (!d) return null;
  if (d.unavailable) {
    return (
      <section className="wide">
        <h2>{d.ticker} · Decision</h2>
        <div className="unavailable">{d.error}</div>
      </section>
    );
  }

  const size = d.sizing;

  return (
    <section className="wide">
      <h2>
        {d.ticker} · Decision · sealed {d.decisionDate}
      </h2>

      {/* ---------- Layer 1: the verdict. Nothing above it is a paragraph. */}
      <div className="verdict">
        <span className="sealed-cap phone-only">Sealed {d.decisionDate} · history, not today</span>
        <span className={`vbadge ${cls(d.decision)}`}>{d.decision}</span>
        <span className="vnum">{d.conviction}<span className="vsub">/100</span></span>
        <span className="vsep">·</span>
        <span className="vfield"><span className="vlab">ref</span> {money(d.referencePrice)}</span>
        <span className="vfield"><span className="vlab">size</span> {size.targetPct}% <span className="vlab">max</span> {size.maxPct}%</span>
        <span className="vfield"><span className="vlab">horizon</span> {d.horizonDays}d</span>
        <span className="vfield"><span className="vlab">vs</span> {d.benchmarks.primary}/{d.benchmarks.secondary}</span>
      </div>

      {/* ---------- Layer 2: what it means, in sentences. */}
      <dl className="plain">
        {plainSummary(d, size).map((r, i) => (
          <div key={i}>
            <dt>{r.lead}</dt>
            <dd>{r.body}</dd>
          </div>
        ))}
      </dl>

      {/* ---------- The bear case, in the same viewport. Never a tab. */}
      <PriceChart decision={d} watch={watch} />

      <div className="caption">Scenarios <em>— the bear row is not behind a click</em></div>
      {d.implausibleTargets?.length > 0 && (
        <div className="whipsaw">
          {d.implausibleTargets.length === 1
            ? "One of these cases is not a scenario"
            : `${d.implausibleTargets.length} of these cases are not scenarios`}
          <span>
            {d.implausibleTargets.map((t, i) => (
              <span key={i} style={{ display: "block", marginBottom: 4 }}>
                {t}
              </span>
            ))}
            This is the engine&rsquo;s own check, and it is not cosmetic: the
            bear case sets the price at which this thesis would be worth acting
            on again, it sizes the position, and it feeds the spread that
            conviction is scored from. 26 of the 39 sealed theses carry one, so
            it is a fault in how the cases are derived rather than a fact about
            this company — a ten-year extrapolation of the worst growth in the
            filer&rsquo;s own record, whose terminal value collapses.
          </span>
        </div>
      )}
      <ScenarioChart scenarios={d.scenarios} reference={d.referencePrice} />
      <table>
        <thead>
          <tr><th>case</th><th>weight</th><th>target</th><th>return</th></tr>
        </thead>
        <tbody>
          {d.scenarios.map((s) => (
            <tr key={s.name} className={s.name === "bear" ? "bearrow" : ""}>
              <td className="rowlabel">{s.name}</td>
              <td>{(s.probability * 100).toFixed(0)}%</td>
              <td>{money(s.targetPrice)}</td>
              <td className={s.returnPct >= 0 ? "good" : "warn"}>{pct(s.returnPct, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* ---------- Layer 3: everything a reader opens to argue with. */}
      <Disclosure title="What would prove this wrong" count={d.invalidations.length}>
        {d.invalidations.map((i, n) => (
          <div className="inv" key={n}>
            <div className="invhead">
              <span className={`tag ${i.materiality === "critical" ? "t-crit" : "t-imp"}`}>
                {i.materiality}
              </span>
              <span className="mono">{i.threshold}</span>
              <span className="faint">→ {i.actionIfTriggered} · check by {i.checkBy || "—"}</span>
            </div>
            <div className="sub">{i.description}</div>
            <div className="faint">observable: {i.observable}</div>
          </div>
        ))}
      </Disclosure>

      <Disclosure title="What we could not establish" count={d.statedUnknowns.length} tone="warnbox">
        {d.statedUnknowns.map((u, n) => (
          <div className="inv" key={n}>
            <div className="invhead">
              <span className={`tag ${u.materiality === "critical" ? "t-crit" : "t-imp"}`}>
                {u.materiality}
              </span>
              <span className="mono">{u.what}</span>
            </div>
            <div className="sub">{u.whyItMatters}</div>
          </div>
        ))}
      </Disclosure>

      <Disclosure title="How the conviction was computed">
        <ConvictionWorking detail={d.convictionDetail} score={d.conviction} />
      </Disclosure>

      <Disclosure title="Sizing and the rule behind it">
        <div className="kv">
          <div><dt>target / max / first tranche</dt><dd>{size.targetPct}% · {size.maxPct}% · {size.tranchePct}%</dd></div>
          <div><dt>rule</dt><dd className="mono">{size.rule}</dd></div>
          <div><dt>stop basis</dt><dd>{size.stopBasis}</dd></div>
        </div>
      </Disclosure>

      <IndicatorContext state={d.indicatorState} study={study} />

      <Disclosure title="Provenance — what produced this" folded>
        <div className="kv">
          <div><dt>agents</dt><dd>{d.provenance.agentRoles.join(", ")}</dd></div>
          <div><dt>model</dt><dd>{d.provenance.llmModel || "none (deterministic)"}</dd></div>
          <div><dt>claims</dt><dd>{d.provenance.claimsAccepted} accepted of {d.provenance.claimsProposed} proposed</dd></div>
          <div><dt>rules</dt><dd className="mono">{d.provenance.convictionModel} · {d.provenance.sizingRule} · {d.provenance.benchmarkRule}</dd></div>
          <div><dt>scenarios from</dt><dd>{d.provenance.scenariosSource}</dd></div>
          <div><dt>benchmark rule</dt><dd className="mono">{d.benchmarks.rule}</dd></div>
          <div><dt>integrity</dt><dd>{d.integrity}</dd></div>
          <div><dt>hash</dt><dd className="mono">{d.contractHash.slice(0, 32)}…</dd></div>
        </div>
        <div className="caption" style={{ paddingLeft: 0 }}>
          What this engine could not do on that date
        </div>
        <ul className="reasons">
          {d.provenance.knownLimitations.map((l, n) => <li key={n}>{l}</li>)}
        </ul>
        {d.provenanceCorrections?.length > 0 && (
          <>
            <div className="caption">Corrections to what this contract says about itself</div>
            {/* The contract is immutable and the hash covers it, so a false
                statement it makes stays as sealed; the correction travels
                beside it. Recorded in provenance_corrections. */}
            {d.provenanceCorrections.map((c, n) => (
              <div className="inv" key={n}>
                <div className="invhead"><span className="tag t-crit">correction</span> found {c.foundAt}</div>
                <p><b>It says:</b> {c.claim}</p>
                <p><b>What is true:</b> {c.correction}</p>
                <p className="sub mono">refuted by {c.refutedBy}</p>
              </div>
            ))}
          </>
        )}
      </Disclosure>

      {d.overvaluation?.full && (
        <Disclosure title="Overvaluation, in full" folded>
          <div className="sub">{d.overvaluation.full}</div>
        </Disclosure>
      )}
    </section>
  );
}
