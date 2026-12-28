// MarketView desks: the paper book, PM brief and News & Macro normalisers,
// on hand-built files (SCHEMAS.md shapes) and on the real data/ export.
//
// Run with:  node --test lib/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import { MAX_NEWS, NEWS_WINDOW_DAYS, bookSummary, deskBrief, macroDesk, pmLists, pmNote, technicalOverride } from "./desks.js";
import { baseValue, levelsFor } from "./levels.js";
import { LISTS, classifyBook, quotesFromScreen } from "./simple.js";

const read = (p) => {
  const f = new URL(p, import.meta.url);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
};

const PB = {
  generated_at: "2026-12-22T21:00:00Z", starting_nav: 100000, nav: 104250.5, cash: 32100, total_return_pct: 4.25,
  spy_return_pct: 2.1, alpha_pct: 2.15,
  positions: [
    { ticker: "LMT", company: "Lockheed Martin", shares: 25, entry_price: 580, current_price: 601.16, stop: 542.5, stop_method: "swing_atr", target: 816.52, weight_pct: 14.4, unrealized_pnl: 529, unrealized_pnl_pct: 3.65, opened_at: "2026-12-22" },
    { ticker: "BAD", current_price: 10, stop: 11, weight_pct: 20 },
  ],
  technical_levels: { T: { price: 23.64, stop: 21.1, stop_method: "swing_atr", ma200: 24.27, regime: "below_200d" } },
};

test("bookSummary: SCHEMAS.md shape in, plain props out; never a stop at or above price", () => {
  const b = bookSummary(PB);
  assert.equal(b.nav, 104250.5);
  assert.equal(b.alpha, 2.15);
  assert.ok(Math.abs(b.cashPct - 30.79) < 0.01);
  assert.deepEqual(b.positions.map((p) => p.t), ["BAD", "LMT"]);
  const bad = b.positions.find((p) => p.t === "BAD");
  assert.equal(bad.stop, null);
  assert.equal(bad.badStop, true);
  assert.equal(b.positions.find((p) => p.t === "LMT").stop, 542.5);
  assert.equal(bookSummary(null), null);
  assert.equal(bookSummary({ positions: [] }), null, "no NAV, no book");
  assert.equal(technicalOverride(PB, "T").stop, 21.1);
  assert.equal(technicalOverride(PB, "X"), null);
});

test("deskBrief: PM call and papers brief, or null", () => {
  const fb = { authority: "pm_desk_live", tickers: { LMT: { pm_call: "buy", conviction: 82, pm_summary: "Backlog strong.", papers_brief: { headline: "Record backlog", bullets: ["a", "", "b"], risks: ["r"], filings_used: ["10-Q 2026-10-28"] } } } };
  const d = deskBrief(fb, "LMT");
  assert.equal(d.call, "BUY");
  assert.deepEqual(d.papers.bullets, ["a", "b"]);
  assert.equal(d.authority, "pm_desk_live");
  assert.equal(deskBrief(fb, "T"), null);
  assert.equal(deskBrief(null, "LMT"), null);
  assert.equal(deskBrief({ tickers: { X: {} } }, "X"), null);
});

test("macroDesk: news_macro.json wins when it has predictions and news", () => {
  const nm = {
    generated_at: "2026-12-22T06:00:00Z",
    macro_predictions: [
      { id: "b", event: "FOMC", release_utc: "2027-01-27T19:00:00Z", fund_prediction: "Hold" },
      { id: "a", event: "Core PCE (Nov)", release_utc: "2026-12-23T13:30:00Z", consensus: "2.8% YoY", kalshi_odds: "84%", fund_prediction: "2.7%", affected_tickers: ["NVDA", "LMT"], sealed_hash: "abc" },
      { event: "no date" },
    ],
    macro_track_record: { total: 3, graded: 1, correct: 1, vs_kalshi_brier: 0.18 },
    news: [
      { id: "n1", published_at: "2026-12-21T06:00:00Z", source: "FT", headline: "Older", url: "javascript:alert(1)" },
      { id: "n2", published_at: "2026-12-22T06:00:00Z", source: "FT", headline: "Newer", url: "https://ft.com/x", tickers: ["LMT"] },
    ],
  };
  const d = macroDesk({ newsMacro: nm, context: read("../data/context.json") });
  assert.equal(d.source, "news_macro");
  assert.deepEqual(d.predictions.map((p) => p.id), ["a", "b"]);
  assert.equal(d.predictions[0].fund, "2.7%");
  assert.deepEqual(d.predictions[0].tickers, ["NVDA", "LMT"]);
  assert.equal(d.track.brier, 0.18);
  assert.deepEqual(d.news.map((n) => n.id), ["n2", "n1"]);
  assert.equal(d.news[1].url, null, "non-http links are dropped");
});

test("macroDesk: falls back to context.json candidates, never inventing a fund prediction", () => {
  const ctx = {
    built_at: "2026-12-21T21:39:42Z",
    macro_banner: { v: 1, stale: false, candidates: [{ kind: "core_pce", label: "Core PCE", with: ["GDP"], at: "2026-12-23T13:30:00Z", detail: { forecast: "0.2%", previous: "0.3%", odds: "Kalshi ≈44%" } }] },
    catalysts: {
      JNJ: [{ kind: "filing", text: "8-K: officer change", source: "SEC", url: "https://sec.gov/x", date: "2026-12-18", expires: "2026-12-25" }],
      OLD: [{ kind: "filing", text: "stale", source: "SEC", date: "2026-11-01", expires: "2026-11-08" }],
    },
  };
  const snap = {
    moves: { rows: [{ ticker: "NVDA", notable: true, headline: "up 10.7% over the week", pricedOn: "2026-12-18", pastWeek: 0.107, decision: "WAIT", sealedOn: "2026-08-28" }, { ticker: "Q", notable: false, headline: "x", pricedOn: "2026-12-18" }] },
    freshLooks: { rows: [{ ticker: "JNJ", lookedOn: "2026-12-20", changedItsMind: true, sealedDecision: "AVOID", decision: "WAIT", conviction: 36, promptedBy: "ledger label changed; no move" }] },
  };
  const d = macroDesk({ newsMacro: { macro_predictions: [], news: [] }, context: ctx, snapshot: snap, listOf: { NVDA: "Soon" } });
  assert.equal(d.source, "context");
  assert.equal(d.predictions.length, 1);
  const p = d.predictions[0];
  assert.equal(p.event, "Core PCE + GDP");
  assert.equal(p.consensus, "0.2%");
  assert.equal(p.kalshi, "Kalshi ≈44%");
  assert.equal(p.fund, null, "no fund prediction is made up");
  assert.equal(d.newsSource, "fallback");
  assert.deepEqual(d.news.map((n) => n.id.split("-")[0]), ["look", "cat", "move"]); // newest first, ties by id
  assert.ok(!d.news.some((n) => n.tickers[0] === "OLD"), `older than ${NEWS_WINDOW_DAYS} days`);
  assert.match(d.news.find((n) => n.id.startsWith("move")).impact, /On Soon\./);
  assert.equal(d.news.find((n) => n.id.startsWith("move")).sentiment, "bullish");
});

test("macroDesk: a stale calendar and no files give an empty desk, not a throw", () => {
  const d = macroDesk({ context: { macro_banner: { stale: true, candidates: [{ label: "CPI", at: "2026-12-23T13:30:00Z" }] } } });
  assert.equal(d.source, "none");
  assert.equal(d.predictions.length, 0);
  assert.equal(d.newsSource, "none");
  assert.deepEqual(macroDesk().news, []);
});

test("macroDesk on the real export: well-formed, capped, sorted", () => {
  const d = macroDesk({ newsMacro: read("../data/news_macro.json"), context: read("../data/context.json"), snapshot: read("../data/snapshot.json") });
  assert.ok(d.news.length <= MAX_NEWS);
  for (const p of d.predictions) assert.ok(p.event && !Number.isNaN(Date.parse(p.at)));
  for (let i = 1; i < d.predictions.length; i++) assert.ok(Date.parse(d.predictions[i - 1].at) <= Date.parse(d.predictions[i].at));
  for (const n of d.news) assert.ok(n.headline && n.source);
});

test("fallback feed: sentiment follows the headline's lead move; one fresh look per name", () => {
  const snap = {
    moves: { rows: [{ ticker: "ABBV", notable: true, headline: "up 11.2% since the thesis was written", pricedOn: "2026-12-18", pastWeek: -0.02 }] },
    freshLooks: { rows: [
      { ticker: "HON", lookedOn: "2026-12-18", changedItsMind: true, sealedDecision: "AVOID", decision: "WAIT" },
      { ticker: "HON", lookedOn: "2026-12-20", changedItsMind: true, sealedDecision: "WAIT", decision: "AVOID", promptedBy: "ledger label changed NO_ACTION -> AVOID (2026-12-19); x" },
    ] },
  };
  const d = macroDesk({ snapshot: snap, builtAt: "2026-12-21T20:00:00Z" });
  assert.equal(d.news.find((n) => n.tickers[0] === "ABBV").sentiment, "bullish");
  const hon = d.news.filter((n) => n.tickers[0] === "HON");
  assert.equal(hon.length, 1);
  assert.equal(hon[0].at, "2026-12-20");
  assert.match(hon[0].impact, /label moved no action → avoid on 2026-12-19/);
});


/* ------------------------------------------------ 1B: the PM drives the lists -- */

const row = (ticker, list, extra = {}) => ({ ticker, list, why: `engine ${list}`, price: 100, keyPrice: null, keyLabel: null, ...extra });
const ENGINE = {
  buy: [row("T", "buy", { keyPrice: 130, keyLabel: "base-case value" }), row("LMT", "buy", { keyPrice: 800, keyLabel: "base-case value" })],
  wait: [row("NVDA", "wait", { keyPrice: 90, keyLabel: "buy below" })],
  sell: [row("PG", "sell", { keyPrice: 95, keyLabel: "base-case value" }), row("JNJ", "sell")],
  avoid: [row("MSFT", "avoid")],
  unclear: [row("ABBV", "unclear"), row("ZZZ", "unclear")],
};
const FB = {
  generated_at: "2026-12-22T07:57:06Z", authority: "pm_desk_live",
  lists: { BUY: ["LMT", "ABBV", "PG"], SOON: ["NVDA"], CLOSE: ["JNJ", "T"], AVOID: ["MSFT"] },
  tickers: {
    T: { pm_call: "CLOSE", conviction: 55, pm_summary: "Margin hit." },
    LMT: { pm_call: "BUY", conviction: 85 }, ABBV: { pm_call: "BUY", conviction: 75 }, PG: { pm_call: "BUY", conviction: 55 },
    NVDA: { pm_call: "SOON", conviction: 65 }, JNJ: { pm_call: "CLOSE", conviction: 60 }, MSFT: { pm_call: "AVOID", conviction: 60 },
  },
};
const tk = (rows) => rows.map((r) => r.ticker);

test("pmLists: fund_brief decides Buy / Soon / Close buckets and their order", () => {
  const out = pmLists(ENGINE, FB, (t) => ({ ABBV: 250 })[t] ?? null);
  assert.equal(out.source, "pm");
  assert.deepEqual(tk(out.lists.buy), ["LMT", "ABBV", "PG"], "PM BUY order");
  assert.deepEqual(tk(out.lists.wait), ["NVDA"]);
  assert.deepEqual(tk(out.lists.sell), ["JNJ", "T"], "PM CLOSE order");
  assert.deepEqual(tk(out.lists.avoid), ["MSFT"]);
  assert.deepEqual(tk(out.lists.unclear), ["ZZZ"], "no PM call: stays where the engine put it");
  assert.deepEqual(out.counts, { buy: 3, wait: 1, sell: 2, avoid: 1, unclear: 1 });
  assert.equal(out.moved, 3);
  const t = out.lists.sell.find((r) => r.ticker === "T");
  assert.equal(t.list, "sell");
  assert.equal(t.engineList, "buy");
  assert.equal(t.engineWhy, "engine buy");
  assert.match(t.why, /^PM desk: close \(conviction 55\)\. Margin hit\./);
  assert.match(pmNote(t), /^PM close 55 · engine: Buy now$/);
  // A name moved onto Buy gets its base-case value as the target key.
  const abbv = out.lists.buy.find((r) => r.ticker === "ABBV");
  assert.equal(abbv.keyLabel, "base-case value");
  assert.equal(abbv.keyPrice, 250);
  // The engine lists are not mutated.
  assert.deepEqual(tk(ENGINE.buy), ["T", "LMT"]);
  assert.equal(ENGINE.buy[0].list, "buy");
});

test("pmLists: T is not in Buy now when the PM says CLOSE", () => {
  const out = pmLists(ENGINE, FB);
  assert.ok(!tk(out.lists.buy).includes("T"));
  assert.ok(tk(out.lists.sell).includes("T"));
});

test("pmLists: no fund brief (or no usable calls) falls back to the engine lists", () => {
  for (const fb of [null, {}, { tickers: {} }, { tickers: { T: { pm_call: "MAYBE" } } }]) {
    const out = pmLists(ENGINE, fb);
    assert.equal(out.source, "engine");
    assert.equal(out.lists, ENGINE);
    assert.equal(out.counts.buy, 2);
    assert.equal(out.moved, 0);
  }
});

test("pmLists on the real export: every PM call lands on its list, T on Close, every stop under price", { skip: !read("../data/fund_brief.json") && "no data/fund_brief.json" }, () => {
  const snap = read("../data/snapshot.json");
  const screen = read("../public/screen.json");
  const fb = read("../data/fund_brief.json");
  const pb = read("../data/paper_book.json");
  const book = classifyBook(snap, screen ? quotesFromScreen(screen) : {});
  const decBy = Object.fromEntries((snap.decisions?.rows || []).map((d) => [d.ticker, d]));
  const out = pmLists(book.lists, fb, (t) => baseValue(decBy[t] || null));
  assert.equal(out.source, "pm");
  const MAP = { BUY: "buy", SOON: "wait", CLOSE: "sell", AVOID: "avoid" };
  for (const [call, ts] of Object.entries(fb.lists || {})) {
    const k = MAP[call];
    if (!k) continue;
    const listed = tk(out.lists[k]);
    // PM order is kept for the names the engine also has a row for.
    assert.deepEqual(listed.filter((t) => ts.includes(t)), ts.filter((t) => listed.includes(t)), `${call} order`);
    for (const t of ts) if (Object.values(book.lists).flat().some((r) => r.ticker === t)) assert.ok(listed.includes(t), `${t} on ${k}`);
  }
  if (fb.tickers?.T?.pm_call === "CLOSE") {
    assert.ok(!tk(out.lists.buy).includes("T"), "T not in Buy now");
    assert.ok(tk(out.lists.sell).includes("T"), "T in Close");
  }
  for (const k of LISTS) {
    for (const r of out.lists[k]) {
      const f = new URL(`../public/bars/${r.ticker}.json`, import.meta.url);
      const bars = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).bars : null;
      const lv = levelsFor(r, bars, baseValue(decBy[r.ticker] || null), technicalOverride(pb, r.ticker));
      for (const s of [lv.stop, lv.techStop]) if (s != null) assert.ok(s < lv.price, `${r.ticker} stop ${s} < ${lv.price}`);
    }
  }
});
