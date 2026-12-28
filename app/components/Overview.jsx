"use client";

import { useEffect, useState } from "react";

import { Ticker } from "@/app/components/Panels";

/**
 * The page's answer to "is there anything I should look at?", before the tables.
 *
 * Forty-five rows of text could not answer it. Every figure below was already in
 * the snapshot; none of it was visible at a glance.
 *
 * Colour is the terminal's own verdict palette (green BUY / amber WAIT / red
 * AVOID), which is a *status* scale, not a series scale. Run through the
 * palette validator against this panel's surface it separates cleanly for
 * normal vision (ΔE 20) and sits on the floor for protanopia (ΔE 8.0), which is
 * permitted only with secondary encoding — so every mark carries its ticker and
 * its verdict as text, and colour never carries identity alone.
 */

const VERDICT_COLOR = {
  BUY: "var(--green)",
  WAIT: "var(--amber)",
  AVOID: "var(--red)",
  REFUSED: "var(--text-faint)",
};

/**
 * The hover, which used to name the same percentage the bar already carries.
 *
 * A bar reading 51% beside a tooltip reading "must fall 51.5%" is the same
 * figure twice at two precisions, and it reads as two different quantities --
 * the 51.5 looks like it might be a price. Meanwhile the number a reader
 * actually wants was never on the page at all: Apple is 315.34 today and this
 * thesis becomes worth acting on at 153.04.
 *
 * So the hover carries the two prices and the percentage becomes the
 * consequence rather than the statement. The decimal goes with it: this is a
 * screening threshold, not a measurement, and one decimal place only invites
 * the reading it caused.
 *
 * Some of these prices are absurd -- Coca-Cola's threshold is 4.43 against a
 * price of 87.55. That is arithmetically what the rule says and is not a
 * sensible statement about Coca-Cola, and showing it is better than hiding it
 * behind a tidy 95%.
 */
function atPrice(r, verdict) {
  const n = (v) =>
    v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2,
                                                  maximumFractionDigits: 2 });
  if (r.price == null || r.triggerPrice == null) {
    return `${r.ticker} — ${verdict} — must fall ${Math.round(r.mustFallPct)}%`;
  }
  return `${r.ticker} — ${verdict} — ${n(r.price)} today, worth acting on ` +
         `below ${n(r.triggerPrice)}, a ${Math.round(r.mustFallPct)}% fall`;
}

function pct(n) {
  return `${n.toFixed(0)}%`;
}

/**
 * Per-mark tooltips, without `<title>`.
 *
 * SVG `<title>` is the obvious way to do this and it does not survive Next 16 /
 * React 19: the server treats `<title>` as document metadata and emits none of
 * them, while the client renders every one inside its `<svg>`. The result was
 * 58 elements present after hydration and absent before it, which is a
 * hydration mismatch and was reported as one.
 *
 * `useState` starting at null renders the same nothing on both sides, so the
 * first paint matches and the tooltip only exists once someone points at
 * something.
 */
function useTip() {
  const [tip, setTip] = useState(null);
  const bind = (text) => ({
    onMouseEnter: (e) =>
      setTip({ text, x: e.clientX, y: e.clientY }),
    onMouseMove: (e) => setTip({ text, x: e.clientX, y: e.clientY }),
    onMouseLeave: () => setTip(null),
    onFocus: (e) => {
      const r = e.target.getBoundingClientRect();
      setTip({ text, x: r.left + r.width / 2, y: r.top });
    },
    onBlur: () => setTip(null),
    tabIndex: 0,
    "aria-label": text,
  });
  const node = tip ? (
    <div className="tip" style={{ left: tip.x + 12, top: tip.y - 34 }} role="status">
      {tip.text}
    </div>
  ) : null;
  return [bind, node];
}



/**
 * Whether the page in front of you is today's page.
 *
 * The failure that costs the most is the silent one: the nightly pass fails,
 * the snapshot is not rebuilt, and the page looks exactly as it did yesterday.
 * It happened on 6 September -- the backup step timed out and sat in a log for
 * a day until somebody happened to read it. The only signal was a timestamp in
 * grey text in the header, which nobody reads because it is right almost every
 * day.
 *
 * The age is computed after mount, never during render. "Hours ago" depends on
 * `now`, which differs between the server and the browser, and rendering it in
 * both places is a hydration mismatch -- the fault this file shipped once
 * already, with SVG `<title>`. `null` until the effect runs means both renders
 * agree on nothing at all, which is the one thing they can always agree on.
 */
const STALE_AFTER_HOURS = 36;

function Staleness({ builtAt }) {
  const [hours, setHours] = useState(null);

  useEffect(() => {
    if (!builtAt) return;
    const age = (Date.now() - new Date(builtAt).getTime()) / 3_600_000;
    setHours(age);
  }, [builtAt]);

  if (hours == null || hours < STALE_AFTER_HOURS) return null;

  const days = Math.floor(hours / 24);
  const age = days >= 1 ? `${days} day${days === 1 ? "" : "s"}` : `${Math.round(hours)} hours`;

  return (
    <div className="stale" role="status">
      <b>This page is {age} old.</b>
      <span>
        The nightly pass rebuilds it every day, so it has missed at least one
        run. Every figure below was true when it was built and may not be now —
        prices especially. Check <code>data/daily.log</code> on the machine that
        publishes it.
      </span>
    </div>
  );
}

/**
 * What happened since yesterday, before anything about the state of the world.
 *
 * Four names hit their trigger price on 6 September. The first of them appeared
 * 6.3 screens down, as line 3 of 28, in a panel whose own opening sentence said
 * "4 name(s) reached a price worth looking at again" -- while the summary tiles
 * at the top said nothing about it at all. The page knew its own news and
 * buried it.
 *
 * Everything here is an event with a date, not a standing fact. When there are
 * no events it says so in one line rather than going quiet, because a strip
 * that disappears is indistinguishable from a strip that failed.
 */
function NewsStrip({ changes, track, onOpen }) {
  const rows = changes || [];
  const triggers = rows.filter((r) => r.what.includes("PRICE REACHED ITS TRIGGER"));
  const filings = rows.filter((r) => r.what.includes("filed since seal"));
  const resolved = track?.resolved?.length || 0;

  const nothing = !triggers.length && !filings.length && !resolved;

  return (
    <div className={`news${triggers.length ? " news-live" : ""}`}>
      <span className="news-label">Today</span>
      <div className="news-items">
        {nothing && (
          <span className="news-quiet">
            No name reached its trigger and nothing was filed. The clock is still
            running{track?.nextDue ? `: ${track.nextDue.count} mark(s) resolve on ${track.nextDue.date}` : ""}.
          </span>
        )}

        {triggers.length > 0 && (
          <span className="news-item news-urgent">
            <b>{triggers.length} reached a price worth a fresh look</b>
            <span className="news-detail">
              {triggers.map((t, i) => (
                <span key={t.ticker}>
                  {i > 0 && " · "}
                  <Ticker symbol={t.ticker} onOpen={onOpen} />
                  {/* The engine's wording is not a stable interface: this
                      matched "at 266.51" and the headline became "has fallen to
                      266.51", so every price on the strip silently became a
                      dash. Take the first number in the sentence, whatever
                      the sentence turns out to be. */}
                  {` at ${(t.headline.match(/([\d][\d,]*\.?\d*)/) || [])[1] || "—"}`}
                </span>
              ))}
              {" — the sealed view belongs to the day it was made"}
            </span>
          </span>
        )}

        {resolved > 0 && (
          <span className="news-item">
            <b>{resolved} mark(s) resolved</b>
            <span className="news-detail">the record has its first evidence</span>
          </span>
        )}

        {filings.length > 0 && (
          <span className="news-item">
            <b>{filings.length} filed something new</b>
            <span className="news-detail">
              <Tickers of={filings} onOpen={onOpen} />
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

/** A run of tickers, each one a way in. */
function Tickers({ of, onOpen, sep = " · " }) {
  return of.map((d, i) => (
    <span key={d.ticker || d}>
      {i > 0 && sep}
      <Ticker symbol={d.ticker || d} onOpen={onOpen} />
    </span>
  ));
}

/* ------------------------------------------------------------------ tiles -- */

function Tiles({ decisions, buyNow, watch, track, onOpen }) {
  // The LATEST view, not the sealed verdict. Filtering decisions for "BUY"
  // listed PEP and PG for months after fresh looks had turned against both
  // (NO_ACTION on 9 Oct, AVOID on 24 Oct) and PG had run past its target.
  // The More page passes Today's Buy now list (the PM desk's calls when
  // fund_brief.json is present, else lib/simple.js); this tile only shows it.
  const actionable = buyNow || [];
  const distances = watch
    .filter((w) => w.mustFallPct != null)
    .sort((a, b) => a.mustFallPct - b.mustFallPct);
  const closest = distances[0];
  const due = track?.nextDue;
  // Contracts sealed before challenger, risk and cio existed.
  const singleAgent = (track?.nextDueEngines || [])
    .filter((e) => e.agents === "fundamentals")
    .reduce((n, e) => n + e.count, 0);

  const tiles = [
    { label: "companies judged", value: decisions.length,
      note: "each verdict locked, and dated" },
    {
      label: "buy now (as on Today)",
      value: actionable.length,
      // Named and unreachable was the whole complaint: the summary said
      // "PEP · PG" as plain text while the only clickable PEP sat three panels
      // further down. The answer was always one click away and the page did
      // not offer the door.
      note: actionable.length ? <Tickers of={actionable} onOpen={onOpen} /> : "none",
      tone: actionable.length ? "good" : null,
    },
    {
      label: "nearest to worth buying",
      value: closest ? pct(closest.mustFallPct) : "—",
      // The percentage alone leaves the reader without the number they want.
      // "AMGN must fall this far" and a bare 18% never says 391.27 or 322.14.
      note: closest ? (
        <>
          <Ticker symbol={closest.ticker} onOpen={onOpen} />{" "}
          {closest.price != null && closest.triggerPrice != null
            ? `${closest.price.toFixed(2)} → ${closest.triggerPrice.toFixed(2)}`
            : "must fall this far"}
        </>
      ) : "nothing computed",
    },
    {
      label: "next scored on",
      value: due ? due.date.slice(5) : "—",
      // Says which engine made them. All seven falling due on 27 September were
      // sealed by `fundamentals` alone -- challenger, risk and cio did not
      // exist on 28 August -- so the first score this record ever produces is
      // not about the engine running today. A headline number without that
      // invites exactly the wrong reading, and no later disclaimer undoes it.
      note: due ? (
        <>
          {due.count} verdicts checked against the market, in {due.inDays} days
          {singleAgent > 0 && (
            <span className="warn" style={{ display: "block", marginTop: 3 }}>
              {singleAgent === due.count ? "all " : `${singleAgent} of them `}
              from the single-agent engine — not the one running now
            </span>
          )}
        </>
      ) : "nothing scheduled",
    },
  ];

  return (
    <div className="tiles">
      {tiles.map((t) => (
        <div className="tile" key={t.label}>
          <div className="tile-label">{t.label}</div>
          <div className={`tile-value${t.tone === "good" ? " good" : ""}`}>{t.value}</div>
          <div className="tile-note">{t.note}</div>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------- how far from mattering -- */

function DistanceChart({ watch, verdictOf }) {
  const rows = watch
    .filter((w) => w.mustFallPct != null)
    .sort((a, b) => a.mustFallPct - b.mustFallPct);
  const unwatchable = watch.filter((w) => w.mustFallPct == null);
  if (!rows.length) return null;

  const max = Math.max(...rows.map((r) => r.mustFallPct));
  const ROW = 22;
  const LABEL = 54;
  const VALUE = 46;
  const W = 720;
  const plot = W - LABEL - VALUE;
  const H = rows.length * ROW + 26;
  // Ticks on a round number above the largest bar, so every label names a value
  // the chart actually reaches.
  const top = Math.ceil(max / 20) * 20;
  const ticks = Array.from({ length: top / 20 + 1 }, (_, i) => i * 20);

  const [bind, tipNode] = useTip();

  return (
    <figure className="chart">
      {tipNode}
      <figcaption>
        <h3>How far is anything from mattering?</h3>
        <p className="sub">
          The fall in price each sealed thesis needs before it is worth acting
          on. {rows.length} of {watch.length} names have one;{" "}
          {unwatchable.length} are too weak to act on at any price.
        </p>
      </figcaption>

      <div className="chart-scroll">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img"
             aria-label={`Required price fall for ${rows.length} names, smallest first`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={LABEL + (t / top) * plot} x2={LABEL + (t / top) * plot}
                    y1={14} y2={H - 12}
                    stroke="var(--panel-border)" strokeWidth="1" />
              <text x={LABEL + (t / top) * plot} y={9} fill="var(--text-faint)"
                    fontSize="9" textAnchor="middle" fontFamily="var(--mono)">
                {t}%
              </text>
            </g>
          ))}

          {rows.map((r, i) => {
            const y = 18 + i * ROW;
            const w = Math.max(2, (r.mustFallPct / top) * plot);
            const colour = VERDICT_COLOR[verdictOf[r.ticker]] || "var(--text-dim)";
            return (
              <g key={r.ticker}
                 {...bind(atPrice(r, verdictOf[r.ticker]))}>
                <text x={LABEL - 8} y={y + 11} fill="var(--text)" fontSize="10.5"
                      textAnchor="end" fontFamily="var(--mono)">
                  {r.ticker}
                </text>
                {/* 4px rounded data-end, anchored to the axis. */}
                <rect x={LABEL} y={y + 2} width={w} height={12} rx="3"
                      fill={colour} opacity="0.85" />
                <text x={LABEL + w + 7} y={y + 11} fill="var(--text-dim)"
                      fontSize="10" fontFamily="var(--mono)">
                  {pct(r.mustFallPct)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <p className="chart-foot">
        Colour is the verdict: <span style={{ color: "var(--green)" }}>BUY</span>{" "}
        · <span style={{ color: "var(--amber)" }}>WAIT</span> ·{" "}
        <span style={{ color: "var(--red)" }}>AVOID</span>. A name can be AVOID
        and still be close — AVOID means at <em>this</em> price.
      </p>
    </figure>
  );
}

/* ----------------------------------------------------- conviction vs the bar -- */

function ConvictionChart({ decisions }) {
  const THRESHOLD = 40;
  const W = 720;
  const PAD = 34;
  const DOT = 11;
  const plot = W - PAD * 2;
  const x = (c) => PAD + (c / 100) * plot;

  // Stack dots that would otherwise sit on top of one another, so the count is
  // visible rather than implied.
  const byScore = {};
  const placed = decisions
    .filter((d) => d.conviction != null)
    .sort((a, b) => a.conviction - b.conviction)
    .map((d) => {
      const bucket = Math.round(d.conviction / 2);
      byScore[bucket] = (byScore[bucket] || 0) + 1;
      return { ...d, tier: byScore[bucket] - 1 };
    });

  // The box is sized to the tallest stack. A fixed height sent the top of a
  // ten-deep column out through the roof of its own chart.
  const tallest = Math.max(1, ...Object.values(byScore));
  const H = 34 + tallest * DOT + 30;

  const below = placed.filter((d) => d.conviction < THRESHOLD).length;

  const [bind, tipNode] = useTip();

  return (
    <figure className="chart">
      {tipNode}
      <figcaption>
        <h3>How strong are these cases?</h3>
        <p className="sub">
          Every sealed decision by conviction. {below} of {placed.length} fall
          below the {THRESHOLD} needed to act — for those, no price makes the
          thesis actionable, and only better evidence would.
        </p>
      </figcaption>

      <div className="chart-scroll">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img"
             aria-label={`Conviction of ${placed.length} sealed decisions against a threshold of ${THRESHOLD}`}>
          <line x1={PAD} x2={W - PAD} y1={H - 26} y2={H - 26}
                stroke="var(--panel-border)" strokeWidth="1" />
          {[0, 20, 40, 60, 80, 100].map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={H - 26} y2={H - 22}
                    stroke="var(--panel-border)" strokeWidth="1" />
              <text x={x(t)} y={H - 11} fill="var(--text-faint)" fontSize="9"
                    textAnchor="middle" fontFamily="var(--mono)">
                {t}
              </text>
            </g>
          ))}

          {/* The bar to act, named where it sits. */}
          <line x1={x(THRESHOLD)} x2={x(THRESHOLD)} y1={22} y2={H - 26}
                stroke="var(--text-dim)" strokeWidth="1" strokeDasharray="3 3" />
          <text x={x(THRESHOLD) + 6} y={17} fill="var(--text-dim)" fontSize="9.5"
                fontFamily="var(--mono)">
            {THRESHOLD} — the bar to act
          </text>

          {placed.map((d) => (
            <circle key={d.ticker} cx={x(d.conviction)} cy={H - 34 - d.tier * DOT}
                    r="4.5" fill={VERDICT_COLOR[d.decision] || "var(--text-dim)"}
                    stroke="var(--panel)" strokeWidth="2"
                    {...bind(`${d.ticker} — ${d.decision} — conviction ${d.conviction}`)} />
          ))}
        </svg>
      </div>
    </figure>
  );
}

/* ------------------------------------------------------------- sector mix -- */

function SectorChart({ decisions }) {
  const counts = {};
  for (const d of decisions) {
    const label = d.benchmarks?.sectorLabel || "Unclassified";
    counts[label] = (counts[label] || 0) + 1;
  }
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = Math.max(...rows.map((r) => r[1]));

  return (
    <figure className="chart">
      <figcaption>
        <h3>Where the record is concentrated</h3>
        <p className="sub">
          Each decision is measured against its sector as well as the market, so
          what the record can say depends on which sectors are in it. There are
          no utilities and no telecoms: their cash flows refuse to value.
        </p>
      </figcaption>
      <div className="sectors">
        {rows.map(([label, n]) => (
          <div className="sector" key={label}>
            <span className="sector-name">{label}</span>
            <span className="sector-bar">
              <span style={{ width: `${(n / max) * 100}%` }} />
            </span>
            <span className="sector-n">{n}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

/* ----------------------------------------------------------------- export -- */

export default function Overview({ decisions, buyNow, watch, track, changes, builtAt, onOpen }) {
  if (!decisions?.length) return null;
  const verdictOf = Object.fromEntries(decisions.map((d) => [d.ticker, d.decision]));

  // `wide` spans the page grid. Without it the whole overview sat in a single
  // column and left half of a 1440px screen empty.
  return (
    <section className="overview wide" id="glance">
      <h2>At a glance</h2>
      <Staleness builtAt={builtAt} />
      <NewsStrip changes={changes} track={track} onOpen={onOpen} />
      <Tiles decisions={decisions} buyNow={buyNow} watch={watch} track={track} onOpen={onOpen} />
      <div className="chart-grid">
        <DistanceChart watch={watch} verdictOf={verdictOf} />
        <SectorChart decisions={decisions} />
      </div>
      {/* Full width: a 0-100 strip squeezed into a side column renders its dots
          at a third of their size, which is how it looked the first time. */}
      <ConvictionChart decisions={decisions} />
    </section>
  );
}
