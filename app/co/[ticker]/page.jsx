import Link from "next/link";
import { notFound } from "next/navigation";

import DataAudit from "@/app/components/DataAudit";
import Decision from "@/app/components/Decision";
import Fundamentals from "@/app/components/Fundamentals";
import ModelOnName from "@/app/components/ModelOnName";
import SiteHeader from "@/app/components/SiteHeader";
import CommandBar from "@/app/components/CommandBar";
import { plainRefusal } from "@/app/components/Panels";
import Technical, { Context } from "@/app/components/Technical";
import { allKeys, companyRecord, tickerCall } from "@/lib/company";
import { Pill, RangeBadge, ViewDate, rangeWhy } from "@/app/components/Simple";
import { LIST_LABEL, money as plainMoney, niceDate } from "@/lib/simple";

export const dynamic = "force-dynamic";

// One page per name, in the order a decision is made. Every fragment the site
// used to hold about a company -- nine places -- is a section here, and the
// section order is the reading order: what we think and why, what the price
// is doing, what the business is worth, who is positioned, what would change
// our mind, how good the data is, how the call will be graded.

const SECTIONS = [
  ["verdict", "Verdict"], ["price", "Price"], ["fundamentals", "Fundamentals"],
  ["positioning", "Positioning"], ["invalidation", "What would change our mind"],
  ["audit", "Data audit"], ["grading", "Grading"], ["history", "Model history"],
  ["filings", "Filings"],
];

// The decision panel's own map, so a HOLD or a SELL is coloured the way the
// panel colours it.
const cls = (d) =>
  ({ BUY: "v-buy", WAIT: "v-wait", HOLD: "v-wait", AVOID: "v-avoid",
     SELL: "v-avoid", REDUCE: "v-avoid", REFUSED: "v-refused", NO_ACTION: "v-none" }[d] || "v-none");

const money = (v) =>
  v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pctOf = (v, d = 1) => (v == null ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(d)}%`);
// A refusal recorded by the engine reads like a traceback: "ScenarioBuildRefused:
// the bear case at -49.02% growth prices the equity at -13.1134…". The head
// gets the sentence; the full text stays in the fresh-looks table below.
const shortRefusal = (text) => {
  if (!text) return "";
  const body = String(text).replace(/^[A-Za-z]+(Refused|Error|Unavailable):\s*/, "");
  const first = body.split(/(?<=[.!?])\s/)[0] || body;
  const cut = first.length > 160 ? first.slice(0, 157).trimEnd() + "…" : first;
  return cut.replace(/[.]$/, "");
};

export async function generateMetadata({ params }) {
  const { ticker } = await params;
  const rec = companyRecord(ticker);
  return { title: rec ? `${rec.key} · ${rec.name} — MarketView` : "Not on the book" };
}

function Section({ id, title, sub, children, hidden }) {
  if (hidden) return null;
  return (
    <section className="wide co-section" id={id}>
      <h2>{title}{sub && <em className="h2sub"> — {sub}</em>}</h2>
      {children}
    </section>
  );
}

function Moved({ m, looks }) {
  if (!m && !looks?.length) return null;
  const cell = (v) => (v == null ? "—" : <span className={v > 0 ? "good" : v < 0 ? "warn" : ""}>{pctOf(v)}</span>);
  return (
    <>
      {m && (
        <>
          <div className="caption">What the price did <em>— priced to {m.pricedOn}; a move is not a verdict</em></div>
          <dl className="kv wide-kv">
            <div><dt>now</dt><dd className="mono">{money(m.price)}</dd></div>
            <div><dt>sealed at</dt><dd className="mono">{money(m.sealedPrice)} on {m.sealedOn}</dd></div>
            <div><dt>day</dt><dd className="mono">{cell(m.pastDay)}</dd></div>
            <div><dt>week</dt><dd className="mono">{cell(m.pastWeek)}</dd></div>
            <div><dt>since the thesis</dt><dd className="mono">{cell(m.sinceSeal)}</dd></div>
            <div><dt>reads as</dt><dd className={m.notable ? "" : "secondary"}>{m.headline}{m.unmeasurable ? ` · ${m.unmeasurable}` : ""}</dd></div>
          </dl>
        </>
      )}
      {looks?.length > 0 && (
        <>
          <div className="caption">Fresh looks <em>— the analysts asked again after a move; an opinion, never part of the record</em></div>
          <div className="chart-scroll">
            <table>
              <thead><tr><th>date</th><th className="left">prompted by</th><th>sealed</th><th>today</th><th>conviction</th><th>at</th></tr></thead>
              <tbody>
                {looks.map((f) => (
                  <tr key={f.lookedOn}>
                    <td className="nowrap">{f.lookedOn}</td>
                    <td className="left clause">{f.promptedBy}</td>
                    <td><span className={`verdict v-${(f.sealedDecision || "none").toLowerCase()}`}>{f.sealedDecision || "—"}</span></td>
                    <td>{f.refused ? <span className="warn errtext">refused: {f.refused}</span> : <span className={`verdict v-${(f.decision || "none").toLowerCase()}`}>{f.decision}</span>}{f.changedItsMind && <span className="badge">changed its mind</span>}</td>
                    <td>{f.conviction ?? "—"}</td>
                    <td>{money(f.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function Invalidation({ rec }) {
  const { decision: d, watch, watchlist, changes } = rec;
  const rows = watchlist?.detail || [];
  const hasTrigger = watch?.mustFallPct != null;
  // A "not watchable" line repeats what the trigger line already says when
  // there is a trigger; it is the whole story when there is not.
  const lines = changes.filter((c) => !(hasTrigger && /not watchable/.test(c.what || "")));
  return (
    <>
      {rec.state === "refused" && (
        <div className="state">
          <span className="verdict v-refused">REFUSED</span>{" "}
          {plainRefusal(watchlist?.summary)}
        </div>
      )}
      {watch && (
        <div className="state">
          {hasTrigger ? (
            <>The price would have to fall <b>{watch.mustFallPct.toFixed(1)}%</b> to <b className="mono">{money(watch.triggerPrice)}</b> before this name becomes actionable on its own thesis (now {money(watch.price)}).</>
          ) : watch.refusedBecause ? (
            <>No price trigger: {plainRefusal(watch.refusedBecause)}</>
          ) : (
            <>{watch.outcome || "No price trigger applies."}</>
          )}
        </div>
      )}
      {d?.invalidations?.length > 0 && (
        <>
          <div className="caption">The conditions the thesis carries <em>— {d.invalidations.length}; any one of them met would prove it wrong</em></div>
          <div className="chart-scroll">
            <table>
              <thead><tr><th className="left">what</th><th className="left">observable</th><th className="left">threshold</th><th className="left">check by</th><th>materiality</th><th className="left">if triggered</th></tr></thead>
              <tbody>
                {d.invalidations.map((i, n) => (
                  <tr key={n}>
                    <td className="left clause">{i.description}</td>
                    <td className="left clause">{i.observable}</td>
                    <td className="left clause">{i.threshold}</td>
                    <td className="left clause">{i.checkBy}</td>
                    <td><span className={`tag ${i.materiality === "critical" ? "t-crit" : "t-imp"}`}>{i.materiality}</span></td>
                    <td className="left clause">{i.actionIfTriggered}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {d?.statedUnknowns?.length > 0 && (
        <>
          <div className="caption">What could not be established <em>— {d.statedUnknowns.length}; each one held the conviction down</em></div>
          {d.statedUnknowns.map((u, n) => (
            <div className="line" key={n}><span className="secondary">unknown</span><span className="clause"><b>{u.what}.</b> {u.whyItMatters}</span></div>
          ))}
        </>
      )}
      {lines.length > 0 ? (
        <>
          <div className="caption">Since the thesis was sealed</div>
          {lines.map((c, i) => (
            <div className="line" key={i}>
              <span className="secondary">{c.ticker}</span>
              <span className="clause">
                {c.headline || c.what}
                {c.headline && c.what && c.what !== c.headline && (
                  <details className="why"><summary>in the engine&rsquo;s words</summary><div className="sub">{c.what}</div></details>
                )}
              </span>
            </div>
          ))}
        </>
      ) : d ? (
        <p className="sub">Nothing on the record has changed since the thesis was sealed: no trigger reached, no new filing that alters the picture, no unresolved condition.</p>
      ) : null}
      {rows.length > 0 && (
        <>
          <div className="caption">On the sealed contract</div>
          <dl className="detail">
            {rows.map((r, i) => (
              <div key={i}><dt>{r.label}</dt><dd>{r.value}</dd></div>
            ))}
          </dl>
        </>
      )}
    </>
  );
}


function Grading({ rec }) {
  const { decision, schedule, today, trackRecord } = rec;
  if (!decision) return null;
  const single = (decision.provenance?.agentRoles || []).length === 1;
  const b = decision.benchmarks || {};
  return (
    <>
      <div className="explain">
        A grade is struck close to close: from the close on the decision date to
        the close on the due date, against the same for <b>{b.primary || "SPY"}</b>
        {b.secondary ? <> and <b>{b.secondary}</b>{b.sectorLabel ? ` (${b.sectorLabel})` : ""}</> : null}.
        {b.rule && <> Benchmark rule: <code>{b.rule}</code>.</>}
        {b.degenerate && <> <span className="warn">The sector benchmark is degenerate for this name.</span></>}
      </div>
      <div className="chart-scroll">
        <table>
          <thead><tr><th>window</th><th>due</th><th className="left">status</th></tr></thead>
          <tbody>
            {schedule.map((s) => (
              <tr key={s.days}>
                <td>{s.label}</td>
                <td className="mono">{s.due}</td>
                <td className="left secondary">{s.due <= today ? <>due — <Link href="/record">see the record</Link></> : `not yet graded · in ${Math.round((Date.parse(s.due) - Date.parse(today)) / 864e5)} days`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {single && (decision.provenanceCorrections?.length > 0 ? (
        <p className="foot">
          The record lists this decision as made by the fundamentals analyst
          alone, and carries a correction: the challenger, risk and CIO agents
          did run, and their output is on this contract. Both the claim and the
          correction are in the decision&rsquo;s provenance above.
        </p>
      ) : (
        <p className="foot warn">
          This decision was made by the fundamentals analyst alone, before the
          challenger, risk and CIO agents existed. Its grades say something about
          that desk, not the current team.
        </p>
      ))}
      {trackRecord?.headline && <p className="foot">Book-wide: {trackRecord.headline} <Link href="/record">The record.</Link></p>}
    </>
  );
}

export default async function CompanyPage({ params }) {
  const { ticker } = await params;
  const rec = companyRecord(ticker);
  if (!rec) notFound();
  const { decision: d, card, row, context, audit } = rec;
  const price = rec.moves?.price ?? row?.price ?? card?.price ?? null;
  const has = {
    verdict: !!d, price: !!card || !!rec.moves || rec.freshLooks.length > 0,
    fundamentals: !!row, positioning: context.length > 0,
    invalidation: !!d || !!rec.watchlist, audit: !!audit || !!d, grading: !!d,
    filings: !!rec.earnings,
    // Shown whenever the engine has exported a backtest: a name without rows
    // gets a stated absence inside the section, not a missing section.
    history: !!rec.backtestBook,
  };
  const looked = rec.freshLooks[rec.freshLooks.length - 1];
  // Today's call, from the same rules as the front page: the plain answer
  // first, then everything else below it.
  const call = tickerCall(rec.key);
  const year = rec.today?.slice(0, 4);

  return (
    <>
      <SiteHeader current={null}>
        <span className="meta">snapshot {rec.builtAt?.slice(0, 16).replace("T", " ")} UTC</span>
      </SiteHeader>

      <div className="co-head">
        <div className="co-id">
          <span className="co-ticker">{rec.key}</span>
          <span className="co-name">{rec.name}</span>
        </div>
        <div className="co-facts">
          {rec.state === "sealed" && (
            <>
              <span className={`verdict ${cls(d.decision)}`}>{d.decision}</span>
              <span className="vfield"><span className="vlab">conviction</span> <b>{d.conviction}</b>/100{d.convictionBand ? ` · ${d.convictionBand}` : ""}</span>
              <span className="vfield"><span className="vlab">sealed</span> {d.decisionDate} at <span className="mono">{money(d.entryPrice)}</span></span>
              <span className="vfield"><span className="vlab">cohort</span> {rec.cohort}</span>
            </>
          )}
          {rec.state === "refused" && (
            <>
              <span className="verdict v-refused">REFUSED</span>
              <span className="vfield secondary">{plainRefusal(rec.watchlist?.summary)}</span>
            </>
          )}
          {rec.state === "looked" && (
            <span className="vfield secondary">
              looked at on {looked.lookedOn} after a move —{" "}
              {looked.refused ? <>refused — {shortRefusal(looked.refused)}</> : <><span className={`verdict ${cls(looked.decision)}`}>{looked.decision}</span> at conviction {looked.conviction}</>}
              ; an opinion, not a sealed decision
            </span>
          )}
          {rec.state === "reference" && <span className="vfield secondary">a reference asset, not a company: no sealed decision</span>}
          {rec.state === "sector" && <span className="vfield secondary">a sector ETF the sealed names are graded against: no decision of its own</span>}
          {rec.state === "unjudged" && <span className="vfield secondary">on the screen, not yet judged by the analysts</span>}
          {price != null && <span className="vfield"><span className="vlab">price</span> <span className="mono">{money(price)}</span></span>}
          {card && <span className="vfield"><span className="vlab">readings</span> {card.bias?.bullish}▲ {card.bias?.bearish}▼ <span className="vsub">untested</span></span>}
        </div>
      </div>

      {call && (
        <div className="co-today simple-box">
          <div className="co-today-head">
            <span className="k-label">today</span>
            <Pill list={call.list}>{LIST_LABEL[call.list]}</Pill>
            {call.outsideRange && <RangeBadge note={call.rangeNote} />}
            <span className="faint">view from the <ViewDate row={call} year={year} /></span>
          </div>
          <p className="co-today-why">{call.why}{call.flag && <span className="call-flag"> {call.flag}.</span>}</p>
          {call.outsideRange && (
            <p className="co-today-range">
              <b>Outside the model&rsquo;s range.</b> {rangeWhy(call.rangeNote)}{" "}
              {call.list === "buy" && "So this is not a clean buy: check it before acting. "}
              <Link href="/guide#range">What this means</Link>
            </p>
          )}
          <div className="co-today-nums">
            <span><span className="k-label">price now</span> <span className="mono">{plainMoney(call.price)}</span></span>
            {call.keyPrice != null && (
              <span><span className="k-label">{call.keyLabel}</span> <span className="mono">{plainMoney(call.keyPrice)}</span></span>
            )}
            {call.sealedVerdict && call.sealedVerdict !== call.viewVerdict && (
              <span className="faint">sealed {call.sealedVerdict} on {niceDate(call.sealedDate, year)} — kept on the <Link href="/record">record</Link></span>
            )}
            <Link href="/guide#lists" className="faint">how this is decided</Link>
          </div>
        </div>
      )}

      <CommandBar securities={allKeys()} context={rec.key} />

      <nav className="subnav" aria-label="Sections">
        {SECTIONS.filter(([id]) => has[id]).map(([id, label]) => (
          <a key={id} href={`#${id}`}>{label}</a>
        ))}
      </nav>

      <main className="co">
        {d && (
          <div id="verdict" className="anchor">
            {/* The decision panel draws the price history itself. */}
            <Decision d={d} watch={rec.watch} study={rec.study} />
          </div>
        )}

        <Section id="price" title="Price" sub="what it is doing, and whether following it has ever paid here" hidden={!has.price}>
          <Moved m={rec.moves} looks={rec.freshLooks} />
          {card && <Technical card={card} judged={rec.judgedHorizon} />}
        </Section>

        <Section id="fundamentals" title="Fundamentals" sub="what the filings say, and what the market pays for it" hidden={!has.fundamentals}>
          <Fundamentals row={row} companies={rec.companies} />
        </Section>

        <Section id="positioning" title="Positioning and sentiment" sub="who holds what, shown and never counted" hidden={!has.positioning}>
          <Context rows={context} />
          <p className="foot">Shown with the date the report is about and the date it was knowable from. No positioning or sentiment rule has been pre-registered and tested against holding, so none contributes to a score.</p>
        </Section>

        <Section id="invalidation" title="What would change our mind" sub="the conditions the thesis carries, and whether any has been met" hidden={!has.invalidation}>
          <Invalidation rec={rec} />
        </Section>

        {audit ? <div id="audit" className="anchor"><DataAudit a={audit} /></div> : d && (
          <Section id="audit" title="Data audit">
            <div className="unavailable">No audit row was exported for this name: the snapshot records what the engine established, and for this decision it recorded nothing. That is an absence, stated.</div>
          </Section>
        )}

        <Section id="grading" title="Grading" sub="when this call is scored, and against what" hidden={!has.grading}>
          <Grading rec={rec} />
        </Section>

        <Section id="history" title="Model history" sub="what the formula alone would have said on each past filing, and what happened next" hidden={!has.history}>
          <ModelOnName ticker={rec.key} rows={rec.backtest} book={rec.backtestBook} decision={d} schedule={rec.schedule} trackRecord={rec.trackRecord} />
        </Section>

        {rec.earnings && (
          <section className="wide co-section" id="filings">
            <h2>Filings<em className="h2sub"> — results in the last four weeks</em></h2>
            <div className="state">{rec.earnings.headline}</div>
            <p className="foot">
              {rec.earnings.last_report}
              {/* The note says "next date unknown" for every name: the SEC
                  records what was filed, not what is scheduled. Said once, in
                  the headline, not repeated as if it were news. */}
              {rec.earnings.note && !rec.earnings.note.includes("unknown") ? ` · ${rec.earnings.note}` : ""}
            </p>
          </section>
        )}
      </main>

      <footer>
        Every figure on this page was computed and sealed on the machine that
        holds the evidence store; this page cannot produce one. <Link href="/">Back to Today</Link>.
      </footer>
    </>
  );
}
