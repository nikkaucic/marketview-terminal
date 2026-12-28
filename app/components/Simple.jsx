import Link from "next/link";

import { HOLD_NIGHTS, LIST_LABEL, P_BEAT_SECTOR, RANGE_LABEL, money, niceDate, signedPct } from "@/lib/simple";

// The building blocks of the simple terminal: a verdict word, a list of calls,
// the freshness line. Server components: no state, nothing that can differ
// between the server and the browser.

const TONE = { buy: "green", wait: "amber", sell: "red", avoid: "red", unclear: "dim" };

export const LIST_BLURB = {
  buy: "The latest view says buy, and the price is still under what the case says the company is worth.",
  wait: <>Worth owning, but only at a lower price. The price to wait for is <span className="desk-only">on the right</span><span className="phone-only">shown under each name</span>.</>,
  sell: "We said buy before. Since then the view turned against it, or the price ran past its value.",
  avoid: "The latest view says avoid at today's price.",
  unclear: "No call to act on: the case is too uncertain, the analysts said take no action, or they declined to judge.",
};

export function Pill({ list, children }) {
  return <span className={`pill pill-${TONE[list] || "dim"}`}>{children || LIST_LABEL[list]}</span>;
}

/** The "outside the model's range" badge. Sits beside a label, never replaces it. */
export function RangeBadge({ note }) {
  return <span className="range-badge" title={note || undefined}>{RANGE_LABEL}</span>;
}

/** The plain reason, without the "Outside the model's range:" prefix the badge already says. */
export function rangeWhy(note) {
  const s = String(note || "").replace(/^Outside the model's range:\s*/, "");
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

/** The date of the view behind a row, with where it came from. */
export function ViewDate({ row, year }) {
  if (!row.viewDate) return <span className="faint">no view</span>;
  if (row.viewSource === "nightly") {
    const p = row.pendingLabel;
    return (
      <span>
        nightly check · steady since {niceDate(row.viewDate, year)}
        {p && ` · ${String(p.label).toLowerCase().replace("_", " ")} for ${p.nights} of ${HOLD_NIGHTS} nights`}
      </span>
    );
  }
  const src = row.viewSource === "fresh" ? "fresh look" : row.viewSource === "sealed" ? "sealed call" : "last tried";
  return <span>{src} · {niceDate(row.viewDate, year)}</span>;
}

function KeyPrice({ row }) {
  if (row.keyPrice == null) return <span className="faint">—</span>;
  const away = row.awayPct;
  return (
    <>
      <span className="k-label">{row.keyLabel}</span>
      <span className="k-value mono">{money(row.keyPrice)}</span>
      {away != null && (
        <span className="k-away mono">
          {row.list === "wait" || row.keyLabel === "worth a look below"
            ? away >= 0 ? "already there" : `${Math.round(-away * 100)}% lower`
            : `${away >= 0 ? "+" : "−"}${Math.abs(Math.round(away * 100))}% vs now`}
        </span>
      )}
    </>
  );
}

export function CallRow({ row, year }) {
  return (
    <li className={`call call-${row.list}`}>
      <Link href={`/co/${row.ticker}`} className="call-id">
        <span className="call-ticker mono">{row.ticker}</span>
        <span className="call-name">{row.name}</span>
      </Link>
      <div className="call-why">
        {row.why}
        {row.flag && <span className="call-flag"> {row.flag}.</span>}
        {row.outsideRange && (
          <p className="call-range"><RangeBadge note={row.rangeNote} /> {rangeWhy(row.rangeNote)}</p>
        )}
      </div>
      <div className="call-nums">
        <div className="call-now">
          <span className="k-label">price now</span>
          <span className="k-value mono">{money(row.price)}</span>
        </div>
        <div className="call-key"><KeyPrice row={row} /></div>
        <div className="call-date"><ViewDate row={row} year={year} /></div>
      </div>
    </li>
  );
}

export function CallList({ kind, rows, year, empty, open = true, title }) {
  const n = rows.length;
  const flagged = rows.filter((r) => r.outsideRange).length;
  const head = (
    <>
      <h2 className={`list-title t-${TONE[kind]}`}>
        {title || LIST_LABEL[kind]} <span className="count">{n}</span>
      </h2>
      <p className="list-blurb">
        {LIST_BLURB[kind]}
        {flagged > 0 && kind === "buy" && (
          <> <b className="range-warn">{flagged === n ? (n === 1 ? "This one is" : "All are") : `${flagged} of these ${flagged === 1 ? "is" : "are"}`} marked &ldquo;{RANGE_LABEL.toLowerCase()}&rdquo;</b>:
          the model&rsquo;s value is so far from the price that it is a rough guess, so {flagged === 1 ? "it is" : "they are"} listed last and{" "}
          {flagged === 1 ? "is" : "are"} not a clean buy. Check before acting.</>
        )}
        {flagged > 0 && kind !== "buy" && (
          <> {flagged} marked &ldquo;{RANGE_LABEL.toLowerCase()}&rdquo;: the model&rsquo;s value for {flagged === 1 ? "it" : "them"} is a rough guess.</>
        )}
      </p>
    </>
  );
  const body = n ? (
    <ul className="calls">{rows.map((r) => <CallRow key={r.ticker} row={r} year={year} />)}</ul>
  ) : (
    <p className="list-empty">{empty || "Nothing here today."}</p>
  );
  if (open) return <section className="list" id={kind}>{head}{body}</section>;
  return (
    <section className="list" id={kind}>
      <details>
        <summary>
          {head}
          <span className="peek">
            {rows.slice(0, 8).map((r) => `${r.ticker}${r.outsideRange ? "*" : ""}`).join(" · ")}{n > 8 ? ` and ${n - 8} more` : ""}
            {rows.slice(0, 8).some((r) => r.outsideRange) && <span className="peek-key"> (* {RANGE_LABEL.toLowerCase()})</span>}
            <span className="show"> — show</span>
          </span>
          <span className="foldctl phone-only" aria-hidden="true">
            <span className="fc-more">Show all {n} ▾</span><span className="fc-less">Hide ▴</span>
          </span>
        </summary>
        {body}
      </details>
    </section>
  );
}

/** When this was true, and whether the views behind it are getting old. */
export function Freshness({ f }) {
  if (!f) return null;
  const year = f.asOf?.slice(0, 4);
  const built = f.builtAt ? `${niceDate(f.builtAt.slice(0, 10), year)}, ${f.builtAt.slice(11, 16)} UTC` : "unknown";
  return (
    <div className="fresh">
      <p>
        Prices from the {niceDate(f.pricedOn, year)} close · record rebuilt {built} ·
        newest fresh look {f.newestFreshLook ? niceDate(f.newestFreshLook, year) : "none"}.
      </p>
      {f.stale && (
        <p className="fresh-warn" role="status">
          <b>Views are getting old.</b>{" "}
          {f.newestFreshLook
            ? <>No fresh look has succeeded since {niceDate(f.newestFreshLook, year)} ({f.freshLookAgeDays} days)</>
            : <>No fresh look has ever succeeded</>}
          {f.failedSince > 0 && <>: {f.failedSince} tries have failed since{f.failureReason ? ` — ${f.failureReason}` : ""}</>}.
          {" "}Each row shows the date of the view behind it; prices are current, opinions are not.
        </p>
      )}
    </div>
  );
}

/** "How past calls did", short. */
export function RecordGlance({ s, year, link = true }) {
  if (!s || !s.calls) return null;
  const pct = (x) => (x == null ? "—" : `${Math.round(x * 100)}%`);
  return (
    <section className="list glance" id="record">
      <h2 className="list-title">How past calls did</h2>
      <div className="glance-grid">
        <div>
          <div className="g-big mono">{s.calls}</div>
          <div className="g-note">calls sealed since {niceDate(s.started, year)}: {s.buy} buy, {s.wait} wait, {s.avoid} avoid</div>
        </div>
        <div>
          <div className="g-big mono">{pct(s.hitRate)}</div>
          <div className="g-note">
            right so far: {s.right} of {s.judged} graded buy/avoid checks (a buy is right if it beat its sector, an avoid if it lagged).
            {s.chance != null && <> Chance alone would score <b className="mono">{(s.chance * 100).toFixed(1)}%</b> on this mix.</>}
          </div>
        </div>
        <div>
          <div className="g-big mono">{s.vsSpyJudged ? pct(s.vsSpyRight / s.vsSpyJudged) : "—"}</div>
          <div className="g-note">right against the S&amp;P 500 on the same checks: {s.vsSpyRight} of {s.vsSpyJudged}</div>
        </div>
        <div>
          <div className="g-big mono">{signedPct(s.avgMoveBuy, 1)}</div>
          <div className="g-note">average move since the call for buys; avoids {signedPct(s.avgMoveAvoid, 1)}, waits {signedPct(s.avgMoveWait, 1)}</div>
        </div>
      </div>
      <p className="list-blurb">
        Early days: the graded checks fall on {s.independentDates || "a few"} separate dates, so treat these as a first reading, not a verdict on the method.
        {s.nextDue && <> Next check {niceDate(s.nextDue.date, year)}.</>}{" "}
        {link && <Link href="/record">Every call and how it played out →</Link>}
      </p>
    </section>
  );
}

const pts = (x) => `${Math.abs(x * 100).toFixed(1)} points`;
const SINCE_TONE = { buy: "green", avoid: "red", wait: "amber" };

/** One group of calls since the day they were made, read in words. */
function sinceRead(kind, g) {
  if (g.vsSpy == null || g.vsSector == null) return "Not enough prices to compare yet.";
  const vs = (x, what) => `${x >= 0 ? "ahead of" : "behind"} ${what} by ${pts(x)}`;
  const both = `${vs(g.vsSpy, "the S&P 500")} and ${vs(g.vsSector, "their sector funds")}`;
  if (kind === "buy") {
    const good = g.vsSector > 0;
    return <>The stocks are {both}. {good ? "That is what a buy wants." : "A buy wants them ahead."} {g.beatSector} of {g.covered} beat {g.covered === 1 ? "its" : "their"} sector fund.</>;
  }
  if (kind === "avoid") {
    const good = g.vsSector < 0;
    return <>The stocks are {both}. {good ? "That is what an avoid wants: to trail." : "An avoid wants them to trail, so this went the wrong way."} Only {g.lagSector} of {g.covered} trailed {g.covered === 1 ? "its" : "their"} sector fund.</>;
  }
  return <>The stocks are {both}. A wait makes no claim, so this is measured, not judged.</>;
}

/** Record page: how each group of sealed calls has done since the call. */
export function SinceTheCall({ s, year }) {
  const since = s?.since;
  if (!since) {
    return (
      <section className="list since" id="since">
        <h2 className="list-title">Since each call</h2>
        <p className="list-blurb">The fund prices needed to compare the calls with the S&amp;P 500 since the day they were made are not in this build.</p>
      </section>
    );
  }
  const groups = [["buy", "Buy calls", since.buy], ["avoid", "Avoid calls", since.avoid], ["wait", "Wait calls", since.wait]]
    .filter(([, , g]) => g && g.calls);
  return (
    <section className="list since" id="since">
      <h2 className="list-title">Since each call, to the {niceDate(since.asOf, year)} close</h2>
      <p className="list-blurb">
        How each group of calls has moved since the day it was made, beside the S&amp;P 500
        fund and each company&rsquo;s own sector fund over exactly the same days. Averages;
        price change only, dividends not counted. This is an extra view, not one of the
        pre-set grades.
      </p>
      <div className="since-grid">
        {groups.map(([kind, label, g]) => (
          <div key={kind} className={`since-card sc-${SINCE_TONE[kind]}`}>
            <h3>{label} <span className="count mono">{g.calls}</span></h3>
            <dl>
              <div><dt>The stocks</dt><dd className="mono">{signedPct(g.move)}</dd></div>
              <div><dt>S&amp;P 500 fund</dt><dd className="mono">{signedPct(g.spy)}</dd></div>
              <div><dt>Their sector funds</dt><dd className="mono">{signedPct(g.sector)}</dd></div>
            </dl>
            <p className="since-read">{sinceRead(kind, g)}</p>
            {g.covered < g.calls && <p className="since-read faint">{g.calls - g.covered} call{g.calls - g.covered === 1 ? "" : "s"} left out: no fund price for {g.calls - g.covered === 1 ? "its" : "their"} date.</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Record page: the hit rate beside what chance alone would score. */
export function ChanceCheck({ s }) {
  if (!s?.judged || s.chance == null) return null;
  const pct1 = (x) => `${(x * 100).toFixed(1)}%`;
  const below = s.hitRate < s.chance;
  const { buy, avoid } = s.chanceMix || {};
  return (
    <section className="list chance" id="chance">
      <h2 className="list-title">Better than chance?</h2>
      <div className="chance-grid">
        <div>
          <div className="g-big mono">{pct1(s.hitRate)}</div>
          <div className="g-note">right so far: {s.right} of {s.judged} graded checks</div>
        </div>
        <div>
          <div className="g-big mono">{pct1(s.chance)}</div>
          <div className="g-note">what chance alone would score on the same checks</div>
        </div>
      </div>
      <p className="list-blurb">
        The bar is not 50%. Most single stocks trail their sector fund, so an avoid
        call is right about {Math.round((1 - P_BEAT_SECTOR) * 100)}% of the time by luck alone, and a buy
        about {Math.round(P_BEAT_SECTOR * 100)}%.
        These checks are mostly avoids ({avoid} of {s.judged}; {buy} buy), so luck
        alone would score {pct1(s.chance)}.{" "}
        {below ? <>So far the calls are <b>below</b> that bar.</> : <>So far the calls are above that bar.</>}{" "}
        The checks fall on only {s.independentDates || "a few"} separate dates and nearly all
        the calls were made on two days, so this is two to four real readings, not {s.judged}.
        It cannot show skill, or the lack of it, yet.
      </p>
    </section>
  );
}
