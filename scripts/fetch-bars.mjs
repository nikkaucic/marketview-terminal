// Real daily OHLC bars for every name on today's book, written to public/bars/.
//
// Run with:  node scripts/fetch-bars.mjs
//
// Same free, no-key Yahoo Finance chart endpoint lib/prices.js uses for gold
// and BTC, but keeping open/high/low as well as close so the charts can draw
// candles. Two years per name: one year on screen plus the 200 sessions the
// 200-day average (the stop / review level) needs.
//
// Bars stop at the snapshot's own pricing date, so a chart never shows a
// candle newer than the price the lists were decided on. Each file's last
// close is checked against that price; a mismatch is reported, not hidden.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { LISTS, classifyBook, quotesFromScreen } from "../lib/simple.js";

const ROOT = new URL("../", import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, ROOT), "utf8"));
const snapshot = read("data/snapshot.json");
const screen = read("public/screen.json");
const book = classifyBook(snapshot, quotesFromScreen(screen));

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const r2 = (v) => Math.round(v * 100) / 100;

async function fetchBars(ticker) {
  const symbol = ticker.replace(/\./g, "-"); // BRK.B -> BRK-B on Yahoo
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=2y&interval=1d`;
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const result = data.chart?.result?.[0];
  if (!result) throw new Error(data.chart?.error?.description || "no result");
  const off = result.meta?.gmtoffset ?? 0;
  const q = result.indicators?.quote?.[0] || {};
  const out = [];
  (result.timestamp || []).forEach((ts, i) => {
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i];
    // Nulls are dropped, never filled: a made-up candle is worse than a gap.
    if ([o, h, l, c].some((v) => v == null || !Number.isFinite(v))) return;
    const date = new Date((ts + off) * 1000).toISOString().slice(0, 10);
    out.push([date, r2(o), r2(h), r2(l), r2(c)]);
  });
  return out;
}

const rows = LISTS.flatMap((k) => book.lists[k]);
const tickers = Array.from(new Set(rows.map((r) => r.ticker))).sort();
const cap = book.freshness?.pricedOn || snapshot.asOf;
const dir = new URL("public/bars/", ROOT);
mkdirSync(dir, { recursive: true });

const index = { source: "Yahoo Finance chart API, daily, split-adjusted", through: cap, fetchedAt: new Date().toISOString(), tickers: {} };
let failed = 0;
for (const t of tickers) {
  try {
    const bars = (await fetchBars(t)).filter((b) => b[0] <= cap);
    if (bars.length < 220) throw new Error(`only ${bars.length} bars`);
    const last = bars.at(-1);
    const want = rows.find((r) => r.ticker === t)?.price;
    const drift = want ? Math.abs(last[4] / want - 1) : null;
    writeFileSync(new URL(`${t}.json`, dir), JSON.stringify({ ticker: t, bars }));
    index.tickers[t] = { bars: bars.length, from: bars[0][0], to: last[0], close: last[4] };
    const warn = drift != null && drift > 0.005 ? `  ! last close ${last[4]} vs snapshot ${want.toFixed(2)}` : "";
    console.log(`${t.padEnd(6)} ${bars.length} bars ${bars[0][0]} -> ${last[0]}${warn}`);
  } catch (e) {
    failed += 1;
    console.log(`${t.padEnd(6)} FAILED: ${e.message}`);
  }
  await new Promise((r) => setTimeout(r, 250));
}
writeFileSync(new URL("index.json", dir), JSON.stringify(index, null, 1));
console.log(`\n${tickers.length - failed} of ${tickers.length} written to public/bars/ (through ${cap})`);
process.exit(failed ? 1 : 0);
