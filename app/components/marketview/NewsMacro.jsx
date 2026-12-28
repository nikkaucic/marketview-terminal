"use client";

import { useEffect, useState } from "react";

import { etDate, etTime } from "@/lib/macro";

// The News & Macro desk on Today: macro event predictions on the left, the
// market and ticker news feed on the right (stacked on a phone). Props come
// from lib/desks.js macroDesk(): data/news_macro.json when the macro desk has
// published, otherwise the engine's macro calendar in data/context.json and
// the cited developments the snapshot already holds. Every time shown is an
// absolute one from the data, so the server HTML and the first client render
// agree; only the countdowns read the reader's clock, after mount.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n) => String(n).padStart(2, "0");

/** "Wed, Dec 23 · 8:30 AM ET" from an ISO instant (US releases run on the New York clock). */
export function eventWhen(iso) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return `${etDate(t)} · ${etTime(t)} ET`;
}

/** "Dec 22, 06:00 UTC" for a timestamp, "Dec 18" for a date. */
function newsWhen(iso) {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const d = new Date(t);
  const day = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return /T\d\d:\d\d/.test(iso) ? `${day}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC` : day;
}

/** "in 1d 6h" / "in 45m" / "released"; nothing until mounted. */
export function Countdown({ at, className = "" }) {
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const t = Date.parse(at);
  if (now == null || Number.isNaN(t)) return null;
  const m = Math.round((t - now) / 60_000);
  let s;
  if (m <= 0) s = m > -90 ? "just released" : "released";
  else if (m < 60) s = `in ${m}m`;
  else if (m < 48 * 60) s = `in ${Math.floor(m / 60)}h ${m % 60}m`;
  else s = `in ${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
  return <span className={`bb-cd ${m <= 0 ? "past" : m < 48 * 60 ? "soon" : ""} ${className}`}>{s}</span>;
}

function Tickers({ list, onPick, known }) {
  if (!list?.length) return null;
  return (
    <span className="bb-tks">
      {list.map((t) => (known.has(t)
        ? <button key={t} type="button" className="bb-tkc" onClick={() => onPick(t)} title={`Show ${t} in the desk`}>{t}</button>
        : <span key={t} className="bb-tkc off">{t}</span>))}
    </span>
  );
}

function Prediction({ p, onPick, known }) {
  const graded = p.status && p.status !== "pending";
  return (
    <article className="bb-mp" data-testid="macro-prediction">
      <div className="bb-mp-top">
        <div>
          <h3>{p.event}</h3>
          <p className="when">{eventWhen(p.at)} <Countdown at={p.at} /></p>
        </div>
        {p.impact && <span className={`bb-imp i-${p.impact.toLowerCase()}`}>{p.impact === "HIGH" ? "High impact" : `${p.impact.charAt(0)}${p.impact.slice(1).toLowerCase()} impact`}</span>}
      </div>
      <dl className="bb-mp-grid">
        <div><dt>Consensus</dt><dd>{p.consensus || "—"}</dd></div>
        <div><dt>Previous</dt><dd>{p.previous || "—"}</dd></div>
        <div className="wide"><dt>Kalshi odds</dt><dd>{p.kalshi ? p.kalshi.replace(/^Kalshi:\s*/i, "") : "—"}</dd></div>
        <div className="wide fund"><dt>Our fund&apos;s prediction</dt><dd>{p.fund || <span className="faint">Not sealed yet: the macro desk has not published a call for this event.</span>}</dd></div>
      </dl>
      {p.marketImpact && <p className="bb-mp-imp"><span className="k">Expected market impact</span>{p.marketImpact}</p>}
      {!p.marketImpact && p.note && <p className="bb-mp-imp"><span className="k">Calendar note</span>{p.note}. No desk view of the market impact yet.</p>}
      {(p.tickers.length > 0 || p.hash || graded) && (
        <div className="bb-mp-foot">
          {p.tickers.length > 0 && <><span className="k">Affects</span><Tickers list={p.tickers} onPick={onPick} known={known} /></>}
          {graded && <span className={`bb-grade ${p.grade === "correct" ? "pos" : p.grade === "wrong" ? "neg" : ""}`}>{p.actual ? `Actual ${p.actual}` : ""}{p.grade ? ` · ${p.grade}` : ""}</span>}
          {p.hash && <span className="mono faint" title={p.hash}>sealed {p.hash.replace(/^sha256[:]?/i, "").slice(0, 8)}</span>}
        </div>
      )}
    </article>
  );
}

function NewsItem({ n, onPick, known }) {
  return (
    <li className="bb-news-i" data-testid="news-item">
      <div className="meta">
        <time>{newsWhen(n.at)}</time>
        <span>{n.url ? <a href={n.url} target="_blank" rel="noopener noreferrer">{n.source}</a> : n.source}</span>
        {n.sentiment && n.sentiment !== "neutral" && <span className={`sent ${n.sentiment === "bullish" ? "pos" : "neg"}`}>{n.sentiment === "bullish" ? "Bullish" : "Bearish"}</span>}
        <Tickers list={n.tickers} onPick={onPick} known={known} />
      </div>
      <p className="hl">{n.url ? <a href={n.url} target="_blank" rel="noopener noreferrer">{n.headline}</a> : n.headline}</p>
      {n.impact && <p className="imp">{n.impact}</p>}
    </li>
  );
}

export default function NewsMacro({ desk, onPick, known: knownList = [] }) {
  const known = new Set(knownList);
  const d = desk || { predictions: [], news: [], source: "none", newsSource: "none" };
  const tr = d.track;
  const srcNote = d.source === "news_macro" ? "Macro desk predictions, sealed before release and graded after."
    : d.source === "context" ? "From the engine's macro calendar (Forex Factory, Fed, BLS, BEA) with Kalshi odds. Fund predictions appear once the macro desk seals them."
      : "No high-impact event in the calendar window.";
  const newsNote = d.newsSource === "news_macro" ? "Filtered by the news desk; one line on why each matters to the book."
    : d.newsSource === "fallback" ? "Cited filings, notable price moves and desk re-runs on names we cover, past 7 days."
      : "";
  return (
    <section className="bb-nm" id="news-macro" aria-labelledby="nm-h" data-testid="news-macro">
      <div className="bb-nm-head">
        <h2 id="nm-h">News &amp; Macro desk</h2>
        <p>{d.generatedAt ? `Updated ${newsWhen(d.generatedAt)}. ` : ""}Context and predictions: display only, they never change a list or a level.</p>
      </div>
      <div className="bb-nm-grid">
        <div className="bb-nm-col">
          <div className="bb-nm-sub">
            <h3>Macro event predictions</h3>
            <span className="muted">{tr ? `Track record: ${tr.correct} of ${tr.graded} graded right${tr.brier != null ? ` · Brier vs Kalshi ${tr.brier.toFixed(3)}` : ""} · ${tr.total} sealed` : "Track record: none graded yet"}</span>
          </div>
          {d.predictions.length ? d.predictions.map((p) => <Prediction key={p.id} p={p} onPick={onPick} known={known} />)
            : <p className="bb-quiet">No upcoming high-impact US events in the calendar window.</p>}
          <p className="bb-fine">{srcNote}</p>
        </div>
        <div className="bb-nm-col">
          <div className="bb-nm-sub">
            <h3>Market &amp; ticker news</h3>
            <span className="muted">{d.news.length ? `${d.news.length} item${d.news.length === 1 ? "" : "s"}` : ""}</span>
          </div>
          {d.news.length ? (
            <ul className="bb-news">{d.news.map((n) => <NewsItem key={n.id} n={n} onPick={onPick} known={known} />)}</ul>
          ) : <p className="bb-quiet">No market or ticker news in the last 7 days.</p>}
          {newsNote && <p className="bb-fine">{newsNote}</p>}
        </div>
      </div>
    </section>
  );
}
