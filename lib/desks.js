// MarketView: the hedge-fund desks the Today terminal shows. Pure, no I/O.
//
// Three optional files the engine exports to data/:
//
//   paper_book.json   the paper hedge fund book: NAV, return vs SPY, positions,
//                     and technical_levels[t] (a stop the levels may prefer)
//   fund_brief.json   the PM desk's call per ticker, with a papers/filings brief
//   news_macro.json   macro event predictions (sealed, graded) and a news feed
//
// Each normaliser takes the parsed JSON (or null) and returns plain props, or
// null / an empty shape when the file is absent or malformed, so the page
// works today with none of them. news & macro falls back to data/context.json
// (the engine's macro calendar candidates and cited catalysts) plus what the
// snapshot already knows (notable moves, fresh looks that changed a view), and
// says which source it used. lib/simple.js still classifies every name; when
// fund_brief.json is present, pmLists() below re-buckets those rows by the PM
// desk's call (Nik decision 1B, 2026-12-22: the PM drives Buy / Soon / Close,
// labelled unvalidated). With no fund brief the engine lists stand unchanged.
// Levels never come from here: stops are still worked out in lib/levels.js
// and are always strictly under the price.

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
const arr = (v) => (Array.isArray(v) ? v : []);
const httpUrl = (u) => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : null);
const ms = (iso) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
};
const DAY = 86_400_000;
export const NEWS_WINDOW_DAYS = 7;
export const MAX_NEWS = 12;
const VERDICT = { BUY: "buy", WAIT: "wait", AVOID: "avoid", NO_ACTION: "no action", REFUSED: "no verdict", SELL: "sell", CLOSE: "close" };
const word = (v) => VERDICT[v] || (v ? String(v).toLowerCase().replace(/_/g, " ") : "—");

/* ---------------------------------------------------------- paper book -- */

/**
 * The paper hedge fund book, or null when there is none. Percent fields are
 * in percent units as exported (4.25 = 4.25%). A position stop at or above
 * its price is dropped and flagged rather than shown: a long's stop is
 * always under the price.
 */
export function bookSummary(pb) {
  if (!pb || typeof pb !== "object" || num(pb.nav) == null) return null;
  const positions = arr(pb.positions).filter((p) => str(p?.ticker)).map((p) => {
    const price = num(p.current_price);
    const stop = num(p.stop);
    const badStop = stop != null && price != null && !(stop < price);
    return {
      t: p.ticker, company: str(p.company), shares: num(p.shares), entry: num(p.entry_price), price,
      stop: badStop ? null : stop, stopMethod: badStop ? null : str(p.stop_method), badStop,
      target: num(p.target), weight: num(p.weight_pct), pnl: num(p.unrealized_pnl), pnlPct: num(p.unrealized_pnl_pct),
      opened: str(p.opened_at), horizon: str(p.horizon),
    };
  }).sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));
  const nav = num(pb.nav);
  const cash = num(pb.cash);
  return {
    asOf: str(pb.generated_at), startingNav: num(pb.starting_nav), nav, cash,
    cashPct: cash != null && nav ? (cash / nav) * 100 : null,
    totalReturn: num(pb.total_return_pct), spyReturn: num(pb.spy_return_pct),
    alpha: num(pb.alpha_pct) ?? (num(pb.total_return_pct) != null && num(pb.spy_return_pct) != null ? pb.total_return_pct - pb.spy_return_pct : null),
    positions, closed: arr(pb.closed_trades).length,
  };
}

/** paper_book.technical_levels[t], or null. */
export function technicalOverride(pb, t) {
  const v = pb?.technical_levels?.[t];
  return v && typeof v === "object" ? v : null;
}

/* ---------------------------------------------------------- fund brief -- */

// PM call -> Today list. SOON is the PM's word for "wait for a better price".
export const PM_LIST = { BUY: "buy", SOON: "wait", WAIT: "wait", CLOSE: "sell", SELL: "sell", AVOID: "avoid", NO_ACTION: "unclear" };
const KEY_FOR = {
  // The key price each list's levels read (lib/levels.js). A moved row keeps
  // only a key that means the same thing on its new list.
  buy: ["base-case value", "price when called"],
  wait: ["buy below", "worth a look below"],
  avoid: ["worth a look below", "buy below"],
  sell: ["base-case value"],
  unclear: ["base-case value"],
};

/** The PM's call for one ticker as a Today list key, or null. */
export function pmListOf(fb, t) {
  const call = str(fb?.tickers?.[t]?.pm_call)?.toUpperCase();
  return call ? PM_LIST[call] || null : null;
}

/**
 * Re-bucket lib/simple.js's lists by the PM desk's calls.
 *   lists   { buy: [row], wait: [...], sell, avoid, unclear } from classifyBook
 *   fb      parsed data/fund_brief.json, or null
 *   base    optional (t) -> base-case value, so a name the PM moves to Buy
 *           can still show its target
 * Returns { lists, counts, source: "pm" | "engine", moved }. A name the PM
 * has no call on stays where the engine put it. Within a list, PM names come
 * in the PM's own order (fund_brief.lists, conviction first), then any
 * engine-only names in their engine order. Every moved row keeps the engine's
 * list and reason (engineList, engineWhy) beside the PM's.
 */
export function pmLists(lists, fb, base = () => null) {
  const keys = Object.keys(lists || {});
  const has = fb && typeof fb === "object" && fb.tickers && typeof fb.tickers === "object"
    && Object.values(fb.tickers).some((v) => v && PM_LIST[str(v.pm_call)?.toUpperCase()]);
  if (!has) {
    return { lists, counts: Object.fromEntries(keys.map((k) => [k, lists[k].length])), source: "engine", moved: 0 };
  }
  const rank = {};
  for (const [call, ts] of Object.entries(fb.lists || {})) arr(ts).forEach((t, i) => { rank[t] = i; });
  const out = Object.fromEntries(keys.map((k) => [k, []]));
  let moved = 0;
  for (const k of keys) {
    lists[k].forEach((row, engineIdx) => {
      const to = pmListOf(fb, row.ticker);
      if (!to || !out[to]) { out[k].push({ ...row, pm: null, engineIdx }); return; }
      const v = fb.tickers[row.ticker];
      const call = str(v.pm_call).toUpperCase();
      const pm = { call, conviction: num(v.conviction), summary: str(v.pm_summary) };
      const r = { ...row, list: to, engineList: k, engineWhy: row.why, pm, engineIdx };
      if (to !== k) {
        moved += 1;
        if (!KEY_FOR[to]?.includes(row.keyLabel)) {
          const b = to === "buy" || to === "sell" || to === "unclear" ? num(base(row.ticker)) : null;
          r.keyPrice = b;
          r.keyLabel = b == null ? null : "base-case value";
          r.awayPct = b != null && num(row.price) ? (b - row.price) / row.price : null;
        }
        r.flag = to === "buy" && row.flag && /buy-below/.test(row.flag) ? null : row.flag;
        r.why = `PM desk: ${word(call)}${pm.conviction != null ? ` (conviction ${pm.conviction})` : ""}.${pm.summary ? ` ${pm.summary}` : ""} The engine had it on ${ENGINE_WORD[k] || k}: ${row.why}`;
      }
      out[to].push(r);
    });
  }
  const order = (a, b) => {
    const ra = a.pm ? rank[a.ticker] ?? 1e6 - (a.pm.conviction ?? 0) : null;
    const rb = b.pm ? rank[b.ticker] ?? 1e6 - (b.pm.conviction ?? 0) : null;
    if (ra != null && rb != null) return ra - rb || a.ticker.localeCompare(b.ticker);
    if (ra != null) return -1;
    if (rb != null) return 1;
    return a.engineIdx - b.engineIdx;
  };
  for (const k of keys) out[k] = out[k].sort(order).map(({ engineIdx, ...r }) => r);
  return { lists: out, counts: Object.fromEntries(keys.map((k) => [k, out[k].length])), source: "pm", moved };
}
const ENGINE_WORD = { buy: "Buy now", wait: "Soon", sell: "Close", avoid: "Avoid", unclear: "No clear call" };

/** The muted one-line note for a row the PM moved, or null to use the engine's. */
export function pmNote(row) {
  if (!row?.pm || row.engineList === row.list) return null;
  return `PM ${word(row.pm.call)}${row.pm.conviction != null ? ` ${row.pm.conviction}` : ""} · engine: ${ENGINE_WORD[row.engineList] || row.engineList}`;
}


/** The PM desk's view on one ticker, or null. */
export function deskBrief(fb, t) {
  const v = fb?.tickers?.[t];
  if (!v || typeof v !== "object") return null;
  const pb = v.papers_brief && typeof v.papers_brief === "object" ? v.papers_brief : null;
  const out = {
    call: str(v.pm_call)?.toUpperCase() || null,
    conviction: num(v.conviction),
    summary: str(v.pm_summary),
    papers: pb ? {
      headline: str(pb.headline),
      bullets: arr(pb.bullets).map(str).filter(Boolean).slice(0, 6),
      risks: arr(pb.risks).map(str).filter(Boolean).slice(0, 4),
      filings: arr(pb.filings_used).map(str).filter(Boolean).slice(0, 6),
    } : null,
    updatedAt: str(v.updated_at),
    authority: str(fb.authority),
  };
  return out.call || out.summary || out.papers ? out : null;
}

/* -------------------------------------------------------- news & macro -- */

function predictionFrom(p) {
  const at = str(p.release_utc);
  if (!str(p.event) || ms(at) == null) return null;
  return {
    id: str(p.id) || `${p.event}-${at}`, event: p.event.trim(), at, impact: str(p.impact)?.toUpperCase() || null,
    consensus: str(p.consensus), previous: str(p.previous), kalshi: str(p.kalshi_odds),
    fund: str(p.fund_prediction), marketImpact: str(p.expected_market_impact),
    tickers: arr(p.affected_tickers).map(str).filter(Boolean).slice(0, 8),
    hash: str(p.sealed_hash), status: str(p.status) || "pending", actual: str(p.actual), grade: str(p.grade) || str(p.grade?.verdict), note: null,
  };
}

function predictionFromCandidate(c) {
  if (!str(c?.label) || ms(c.at) == null) return null;
  const d = c.detail && typeof c.detail === "object" ? c.detail : {};
  const also = arr(c.with).map(str).filter(Boolean);
  return {
    id: `ctx-${c.kind || c.label}-${c.at}`, event: [c.label, ...also].join(" + "), at: c.at, impact: "HIGH",
    consensus: str(d.forecast), previous: str(d.previous), kalshi: str(d.odds),
    fund: null, marketImpact: null, note: str(c.note), tickers: [], hash: null, status: "pending", actual: null, grade: null,
  };
}

function newsFrom(n) {
  if (!str(n?.headline)) return null;
  return {
    id: str(n.id) || `${n.source}-${n.published_at}-${n.headline}`.slice(0, 120), at: str(n.published_at),
    source: str(n.source) || "News", url: httpUrl(n.url), headline: n.headline.trim(),
    impact: str(n.impact_summary), tickers: arr(n.tickers).map(str).filter(Boolean).slice(0, 6),
    category: str(n.category) || "ticker", sentiment: str(n.sentiment) || "neutral",
  };
}

/**
 * Fallback feed from what the site already has, all real and cited:
 *   context.json catalysts     (FT / Yahoo / SEC, filtered by the engine)
 *   snapshot.moves (notable)   past-week price moves on names we cover
 *   snapshot.freshLooks        a desk re-run that changed its view
 * Kept to the NEWS_WINDOW_DAYS before the data was built (decided at build
 * time, so server and browser render the same list).
 */
function fallbackNews(context, snapshot, listOf, refMs) {
  const out = [];
  const inWindow = (iso) => {
    const t = ms(iso);
    return t != null && (refMs == null || (refMs - t <= NEWS_WINDOW_DAYS * DAY && t - refMs <= DAY));
  };
  const where = (t) => (listOf?.[t] ? ` On ${listOf[t]}.` : "");
  for (const [t, list] of Object.entries(context?.catalysts || {})) {
    for (const c of arr(list)) {
      if (!str(c?.text) || !str(c?.source) || !inWindow(c.date)) continue;
      out.push({
        id: `cat-${t}-${c.date}-${c.kind}`, at: c.date, source: c.source, url: httpUrl(c.url), headline: `${t}: ${c.text.trim()}`,
        impact: `Cited catalyst, context only.${where(t)}`, tickers: [t], category: c.kind === "macro" ? "macro" : "ticker", sentiment: "neutral",
      });
    }
  }
  for (const m of arr(snapshot?.moves?.rows)) {
    if (!m?.notable || !str(m.ticker) || !str(m.headline) || !inWindow(m.pricedOn)) continue;
    // Sentiment follows the move the headline leads with ("up 11.2% since ..."), not a different window.
    const lead = /^\s*(up|down)\b/i.exec(m.headline)?.[1]?.toLowerCase();
    out.push({
      id: `move-${m.ticker}-${m.pricedOn}`, at: m.pricedOn, source: "Price data", url: null,
      headline: `${m.ticker} ${m.headline}`,
      impact: `${m.decision ? `Sealed ${word(m.decision)} from ${m.sealedOn || "earlier"}.` : ""}${where(m.ticker)}`.trim() || null,
      tickers: [m.ticker], category: "ticker", sentiment: lead === "up" ? "bullish" : lead === "down" ? "bearish" : "neutral",
    });
  }
  // Only the newest re-run per name: three looks at HON in three days is one development.
  const latest = new Map();
  for (const f of arr(snapshot?.freshLooks?.rows)) {
    if (!f?.changedItsMind || !str(f.ticker) || !f.decision || !inWindow(f.lookedOn)) continue;
    const prev = latest.get(f.ticker);
    if (!prev || String(f.lookedOn) > String(prev.lookedOn)) latest.set(f.ticker, f);
  }
  for (const f of latest.values()) {
    const why = plainPrompt(str(f.promptedBy)?.split(";")[0]);
    out.push({
      id: `look-${f.ticker}-${f.lookedOn}`, at: f.lookedOn, source: "Desk · fresh look", url: null,
      headline: `${f.ticker}: fresh look turned ${word(f.sealedDecision)} → ${word(f.decision)}${num(f.conviction) != null ? ` (conviction ${f.conviction})` : ""}`,
      impact: `${why ? `Prompted by: ${why}.` : ""}${where(f.ticker)}`.trim() || null,
      tickers: [f.ticker], category: "ticker", sentiment: f.decision === "BUY" ? "bullish" : f.sealedDecision === "BUY" ? "bearish" : "neutral",
    });
  }
  return out;
}

/** "ledger label changed NO_ACTION -> AVOID (2026-12-19)" -> "label moved no action → avoid on 2026-12-19". */
function plainPrompt(s) {
  if (!s) return null;
  return s.replace(/ledger label changed\s+([A-Z_]+)\s*->\s*([A-Z_]+)(?:\s*\((\d{4}-\d\d-\d\d)\))?/,
    (_, a, b, d) => `label moved ${word(a)} → ${word(b)}${d ? ` on ${d}` : ""}`);
}

const byNewest = (a, b) => (ms(b.at) ?? 0) - (ms(a.at) ?? 0) || String(a.id).localeCompare(String(b.id));

/**
 * The News & Macro desk: { predictions, track, news, source, newsSource, generatedAt }.
 *   newsMacro  parsed data/news_macro.json or null
 *   context    parsed data/context.json (display_only) or null
 *   snapshot   data/snapshot.json, for the fallback feed
 *   listOf     ticker -> "Buy now" / "Soon" / ... for one-line impact
 */
export function macroDesk({ newsMacro = null, context = null, snapshot = null, listOf = {}, builtAt = null } = {}) {
  const nm = newsMacro && typeof newsMacro === "object" ? newsMacro : null;
  let predictions = arr(nm?.macro_predictions).map(predictionFrom).filter(Boolean);
  let source = "news_macro";
  if (!predictions.length) {
    const mb = context?.macro_banner;
    predictions = mb && mb.stale !== true ? arr(mb.candidates).map(predictionFromCandidate).filter(Boolean) : [];
    source = predictions.length ? "context" : "none";
  }
  predictions.sort((a, b) => ms(a.at) - ms(b.at));

  let news = arr(nm?.news).map(newsFrom).filter(Boolean);
  let newsSource = "news_macro";
  if (!news.length) {
    const ref = ms(context?.built_at) ?? ms(builtAt);
    news = fallbackNews(context, snapshot, listOf, ref);
    newsSource = news.length ? "fallback" : "none";
  }
  news.sort(byNewest);

  const tr = nm?.macro_track_record;
  const track = tr && typeof tr === "object" ? {
    total: num(tr.total) ?? 0, graded: num(tr.graded) ?? 0, correct: num(tr.correct) ?? 0, brier: num(tr.vs_kalshi_brier),
  } : null;
  return {
    predictions, track, news: news.slice(0, MAX_NEWS), source, newsSource,
    generatedAt: str(nm?.generated_at) || str(context?.built_at) || null,
  };
}
