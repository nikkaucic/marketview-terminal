// MarketView levels: checked on hand-built rows, and as rules over the real
// export and the real bars in public/bars/ (refreshed with the snapshot, so
// the real-data tests check invariants, not one night's numbers).
//
// Run with:  node --test lib/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import { LISTS, classifyBook, quotesFromScreen } from "./simple.js";
import {
  FALLBACK_ATR, MIN_RR, STOP_DAYS, STOP_METHOD, absPct, atr, baseValue, calledBuy, contextLine, hashGroups, levelsFor,
  pct, rowNote, shortRule, sma, swings, technicals, trendLabel,
} from "./levels.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const snapshot = read("../data/snapshot.json");
const book = classifyBook(snapshot, quotesFromScreen(read("../public/screen.json")));
const rows = LISTS.flatMap((k) => book.lists[k]);
const decisions = Object.fromEntries((snapshot.decisions?.rows || []).map((d) => [d.ticker, d]));
const barsOf = (t) => {
  const f = new URL(`../public/bars/${t}.json`, import.meta.url);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).bars : null;
};
const flat = (n, close) => Array.from({ length: n }, (_, i) => [`d${i}`, close, close, close, close]);
// A gentle zig-zag around `mid` with a 1-wide daily range: ATR is about 1 and
// there is a confirmed swing low every 8 bars at mid - 2.
const zig = (n, mid) => Array.from({ length: n }, (_, i) => {
  const c = mid + [0, -1, -2, -1, 0, 1, 2, 1][i % 8];
  return [`d${i}`, c, c + 0.5, c - 0.5, c];
});
const paperBook = (() => {
  const f = new URL("../data/paper_book.json", import.meta.url);
  try { return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null; } catch { return null; }
})();
const overrideOf = (t) => paperBook?.technical_levels?.[t] || null;
const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test("sma: mean of the last n closes, null without enough history", () => {
  assert.equal(sma(flat(199, 10)), null);
  const bars = [...flat(100, 10), ...flat(200, 20)];
  assert.equal(sma(bars), 20);
  assert.equal(sma(bars, 300), (100 * 10 + 200 * 20) / 300);
});

test("atr and swings: true range mean, confirmed swing lows only", () => {
  const bars = zig(40, 100);
  close(atr(bars), 1, 0.5);
  const lows = swings(bars, "low");
  assert.ok(lows.length >= 3);
  for (const l of lows) close(l.price, 97.5);
  assert.equal(atr(flat(10, 5)), null);
});

test("stop: nearest swing low at least one ATR under price, less half an ATR", () => {
  const bars = zig(260, 100);
  const t = technicals(bars, 101);
  assert.equal(t.stopMethod, STOP_METHOD);
  close(t.support, 97.5);
  close(t.stop, 97.5 - 0.5 * t.atr14);
  assert.ok(t.stop < 101);
});

test("stop never sits above price, even with the 200-day average far above (the T / BMY bug)", () => {
  // 200 bars at 30, then a slide to 23.6: the 200-day average is ~29, far above.
  const bars = [...zig(200, 30), ...Array.from({ length: 40 }, (_, i) => {
    const c = 30 - (i + 1) * 0.16;
    return [`s${i}`, c + 0.1, c + 0.3, c - 0.3, c];
  })];
  const price = bars.at(-1)[4];
  const t = technicals(bars, price);
  assert.ok(t.ma200 > price, "fixture: 200d above price");
  assert.equal(t.regime, "below_200d");
  assert.ok(t.stop != null && t.stop < price, `stop ${t.stop} vs price ${price}`);
  assert.equal(t.stopMethod, "atr"); // no swing low under the price in a straight slide
  close(t.stop, price - FALLBACK_ATR * t.atr14);
  assert.match(trendLabel(t), /^Below 200d avg \(\$\d/);
  const row = { list: "buy", price, keyPrice: 40, keyLabel: "base-case value", outsideRange: false };
  const lv = levelsFor(row, bars);
  assert.ok(lv.stop < price && lv.stop < lv.buyUpTo && lv.buyUpTo < lv.target);
  assert.match(contextLine(row, lv).map((x) => x[0]).join(""), /Below 200d avg/);
});

test("stop: a paper-book stop wins only when it is under the price", () => {
  const bars = zig(260, 100);
  assert.equal(technicals(bars, 101, { stop: 95, stop_method: "swing_atr" }).stop, 95);
  const above = technicals(bars, 101, { stop: 104, stop_method: "bad" });
  assert.ok(above.stop < 101 && above.stopMethod === STOP_METHOD, "an above-price override is ignored");
  assert.equal(technicals(flat(260, 100), 100).stop, null, "zero range: no stop rather than one at the price");
  assert.equal(technicals(null, 100).stop, null);
});

test("buy: buy-up-to is the price that gives exactly MIN_RR to 1 between stop and target", () => {
  const row = { list: "buy", price: 101, keyPrice: 200, keyLabel: "base-case value", outsideRange: false };
  const lv = levelsFor(row, zig(STOP_DAYS + 20, 100));
  assert.ok(lv.stop < 101);
  assert.equal(lv.target, 200);
  close(lv.buyUpTo, (200 + MIN_RR * lv.stop) / (1 + MIN_RR));
  close((lv.target - lv.buyUpTo) / (lv.buyUpTo - lv.stop), MIN_RR);
  close(lv.rr, (200 - 101) / (101 - lv.stop));
  close(lv.upside, 99 / 101);
});

test("buy outside the model's range: the value is rough, never a target", () => {
  const row = { list: "buy", price: 50, keyPrice: 250, keyLabel: "base-case value", outsideRange: true };
  const lv = levelsFor(row, zig(STOP_DAYS, 50));
  assert.equal(lv.target, null);
  assert.equal(lv.targetRough, 250);
  assert.equal(lv.buyUpTo, null);
  assert.equal(lv.rr, null);
  assert.ok(lv.stop < 50);
  assert.match(contextLine(row, lv).map((s) => s[0]).join(""), /5\.0× the price, outside the model’s range/);
});

test("buy with no contract: buy-up-to is the price it was called at, nothing invented", () => {
  const row = { list: "buy", price: 23.6, keyPrice: 25.5, keyLabel: "price when called", outsideRange: false };
  const lv = levelsFor(row, null);
  assert.equal(lv.buyUpTo, 25.5);
  assert.equal(lv.buyUpToBasis, "called");
  assert.equal(lv.target, null);
  assert.equal(lv.stop, null);
  assert.equal(rowNote(row), "No sealed contract yet");
});

test("wait: trigger and distance; sell: base value and distance", () => {
  const w = levelsFor({ list: "wait", price: 100, keyPrice: 90, keyLabel: "buy below" }, null);
  assert.equal(w.trigger, 90);
  close(w.away, -0.1);
  assert.equal(pct(w.away), "−10.0%");
  const s = levelsFor({ list: "sell", price: 100, keyPrice: 120, keyLabel: "base-case value" }, null);
  assert.equal(s.base, 120);
  close(s.vsBase, 0.2);
  assert.equal(s.stop, null);
});

test("calledBuy follows lib/simple.js: sealed BUY first, else the first fresh BUY that is not today's view", () => {
  assert.deepEqual(calledBuy({ decision: "BUY", decisionDate: "2026-09-06" }, [], {}), { date: "2026-09-06", source: "sealed" });
  const looks = [{ lookedOn: "2026-12-20", decision: "WAIT" }, { lookedOn: "2026-12-18", decision: "BUY" }];
  assert.deepEqual(calledBuy({ decision: "AVOID" }, looks, { viewSource: "fresh", viewDate: "2026-12-20" }), { date: "2026-12-18", source: "fresh" });
  assert.equal(calledBuy(null, [], {}), null);
});

test("small formatters", () => {
  assert.equal(absPct(-0.0412), "4.1%");
  assert.equal(pct(0.358), "+35.8%");
  assert.equal(pct(0), "0.0%");
  assert.deepEqual(hashGroups("a1dfc9518675317f8fb7"), ["a1dfc951", "8675317f", "8fb7"]);
  assert.equal(shortRule("Operating margin compresses materially below current level, indicating program losses"),
    "Operating margin compresses materially below current level");
  assert.ok(shortRule("x".repeat(200)).length <= 78);
});

/* ------------------------------------------------------- real export -- */

test("every name on the book has real daily bars ending on the snapshot's pricing date", () => {
  const through = book.freshness.pricedOn;
  for (const r of rows) {
    const bars = barsOf(r.ticker);
    assert.ok(bars, `${r.ticker}: no public/bars file`);
    assert.ok(bars.length >= STOP_DAYS + 20, `${r.ticker}: ${bars.length} bars`);
    assert.equal(bars.at(-1)[0], through, `${r.ticker}: last bar ${bars.at(-1)[0]}`);
    for (const [d, o, h, l, c] of bars) assert.ok(l <= Math.min(o, c) + 1e-9 && h >= Math.max(o, c) - 1e-9, `${r.ticker} ${d}: bad candle`);
    if (r.price) assert.ok(Math.abs(bars.at(-1)[4] / r.price - 1) < 0.005, `${r.ticker}: last close ${bars.at(-1)[4]} vs price ${r.price}`);
  }
});

test("real buy rows: levels obey the rules whatever the night", () => {
  for (const r of book.lists.buy) {
    const lv = levelsFor(r, barsOf(r.ticker), baseValue(decisions[r.ticker]));
    if (r.outsideRange) {
      assert.equal(lv.target, null, `${r.ticker}: rough value used as target`);
      assert.equal(lv.rr, null);
      continue;
    }
    if (lv.target != null && lv.stop != null && lv.target > lv.stop) {
      assert.ok(lv.stop < lv.buyUpTo && lv.buyUpTo < lv.target, `${r.ticker}: buy-up-to outside stop..target`);
      close((lv.target - lv.buyUpTo) / (lv.buyUpTo - lv.stop), MIN_RR, 1e-9);
      if (lv.rr != null) assert.equal(lv.rr >= MIN_RR, r.price <= lv.buyUpTo, `${r.ticker}: R:R vs buy-up-to disagree`);
    }
    assert.ok(rowNote(r).length > 0);
    assert.ok(contextLine(r, lv).length > 0);
  }
});

test("real wait and sell rows: trigger and base value come straight from the row", () => {
  for (const r of book.lists.wait) {
    const lv = levelsFor(r, barsOf(r.ticker));
    assert.equal(lv.trigger, r.keyPrice);
    close(lv.away, r.awayPct, 1e-12);
  }
  for (const r of book.lists.sell) {
    const lv = levelsFor(r, barsOf(r.ticker), baseValue(decisions[r.ticker]));
    if (r.keyPrice != null) close(lv.base, r.keyPrice, 1e-9);
    const looks = (snapshot.freshLooks?.rows || []).filter((f) => f.ticker === r.ticker);
    assert.match(rowNote(r, { called: calledBuy(decisions[r.ticker], looks, r) }), /→|passed/);
  }
});

test("STRICT: the stop is under today's price for EVERY ticker in the snapshot", () => {
  assert.ok(rows.length >= 50, `only ${rows.length} rows`);
  const seen = new Set();
  for (const r of rows) {
    const lv = levelsFor(r, barsOf(r.ticker), baseValue(decisions[r.ticker]), overrideOf(r.ticker));
    assert.ok(lv.techStop != null, `${r.ticker}: no stop`);
    assert.ok(lv.techStop < r.price, `${r.ticker}: stop ${lv.techStop} >= price ${r.price}`);
    if (r.list === "buy") assert.ok(lv.stop != null && lv.stop < r.price, `${r.ticker}: buy stop ${lv.stop} >= price ${r.price}`);
    if (lv.ma200 != null) assert.equal(lv.regime, r.price >= lv.ma200 ? "above_200d" : "below_200d", r.ticker);
    seen.add(r.ticker);
  }
  for (const t of ["T", "BMY", "LMT"]) {
    const r = rows.find((x) => x.ticker === t);
    if (!r) continue; // the lists move nightly; the loop above already covers whoever is on them
    const lv = levelsFor(r, barsOf(t), baseValue(decisions[t]), overrideOf(t));
    assert.ok(lv.techStop < r.price, `${t}: stop ${lv.techStop} vs ${r.price}`);
    if (lv.ma200 > r.price) assert.ok(lv.techStop < lv.ma200, `${t}: 200d average used as stop`);
  }
  assert.ok(seen.size === rows.length);
});

test("STRICT: data/paper_book.json, when present, never carries a stop at or above price", () => {
  if (!paperBook) return;
  for (const p of paperBook.positions || []) {
    if (typeof p.stop === "number" && typeof p.current_price === "number") assert.ok(p.stop < p.current_price, `${p.ticker}: position stop`);
  }
  for (const [t, v] of Object.entries(paperBook.technical_levels || {})) {
    if (typeof v?.stop === "number" && typeof v?.price === "number") assert.ok(v.stop < v.price, `${t}: technical stop`);
  }
});
