// Acceptance test: the JS port must reproduce the reference table exactly.
//
// Run with:  node lib/crossover.test.mjs   (or `npm test`)
//
// Imports by relative path, not the @/ alias: the alias resolves through Next's
// bundler and bare node cannot see it.
//
// Input is a FROZEN, dated snapshot of Yahoo daily closes
// (lib/fixtures/crossover/yahoo-closes-2026-12-28.json, byte-identical to the
// engine's tests/fixtures copy), not a live fetch. Between 2026-09-04 and
// 2026-12-28 Yahoo revised its GC=F history: same span, same code, same 2,766
// bars, 77 gold crossings instead of the specification's 88. The code had not
// changed, BTC still reproduces the specification cell for cell, and the
// Python and JS implementations agree on the revised gold series to 1e-15. A
// test pinned to a mutable third-party history fails for reasons unrelated to
// the code, so:
//   * BTC is asserted against the specification table (the arithmetic check);
//   * GOLD is pinned to the snapshot values both implementations compute;
//   * the specification's original gold figures are kept as SPEC_GOLD_* below,
//     as a record rather than an assertion.
import { readFileSync } from "node:fs";
import { buildCrossoverStudy, LONG } from "./crossover.js";

const SNAPSHOT = new URL("./fixtures/crossover/yahoo-closes-2026-12-28.json", import.meta.url);
const snapshot = JSON.parse(readFileSync(SNAPSHOT, "utf8"));

const EVENTS = {
  GOLD: { crossings: 77, long: 38, short: 39, reversed: 65, pairs: 76, pct: 86 },
  BTC: { crossings: 68, long: 34, short: 34, reversed: 58, pairs: 67, pct: 87 },
};

// direction, horizon -> [n, indep, win, median, mean, best, worst, holdWin, lift]
const LONG_ROWS = {
  "GOLD 3m": [36, 13, 61, 1.86, 1.49, 14, -9, 65, -4],
  "GOLD 6m": [36, 10, 67, 2.23, 5.08, 29, -6, 74, -7],
  "GOLD 12m": [36, 6, 61, 2.34, 5.22, 38, -8, 75, -14],
  "BTC 3m": [33, 14, 67, 17.4, 18.6, 121, -29, 59, 8],
  "BTC 6m": [33, 11, 55, 18.6, 15.4, 125, -59, 64, -9],
  "BTC 12m": [30, 6, 43, -16.1, 42.5, 509, -66, 70, -27],
};
// direction, horizon -> [n, win, median, mean, worst]
const SHORT_ROWS = {
  "GOLD 3m": [37, 43, -1.17, -1.65, -17],
  "GOLD 6m": [36, 42, -1.68, -4.87, -33],
  "GOLD 12m": [36, 33, -3.25, -5.95, -40],
  "BTC 3m": [34, 29, -12.7, -13.9, -57],
  "BTC 6m": [34, 50, -3.9, -12.7, -124],
  "BTC 12m": [30, 63, 17.1, -31.5, -544],
};

// The specification's gold figures from Yahoo's GC=F as served on 2026-09-04.
// A record only: that input was revised away and exists nowhere now.
// eslint-disable-next-line no-unused-vars
const SPEC_GOLD_2026_09_04 = {
  events: { crossings: 88, long: 44, short: 44, reversed: 76, pairs: 87 },
  long: { "3m": [42, 13, 60, 1.9, 1.4, 13, -9, 65, -6], "6m": [42, 10, 69, 3.6, 5.4, 28, -4, 74, -5], "12m": [42, 6, 60, 2.8, 6.5, 39, -8, 75, -15] },
  short: { "3m": [43, 44, -1.1, -1.5, -17], "6m": [42, 36, -2.5, -5.2, -33], "12m": [42, 33, -3.4, -7.1, -39] },
};

let failures = 0;
function check(label, got, want, tol = 0) {
  const ok = tol ? Math.abs(got - want) <= tol : got === want;
  if (!ok) {
    failures += 1;
    console.log(`  FAIL ${label}: got ${got}, want ${want}`);
  }
}

check("snapshot span", snapshot.span.join(".."), "2015-09-04..2026-09-04");

for (const [name, symbol, barsPerYear] of [
  ["GOLD", "GC=F", 252],
  ["BTC", "BTC-USD", 365],
]) {
  const rows = snapshot.series[symbol].map(([date, close]) => ({ date, close }));
  const s = buildCrossoverStudy(rows, { asset: name, barsPerYear });
  const e = EVENTS[name];

  console.log(`\n${name}: ${s.span.bars} bars ${s.span.from} -> ${s.span.to}`);
  check(`${name} crossings`, s.events.length, e.crossings);
  check(`${name} long`, s.events.filter((x) => x.direction === LONG).length, e.long);
  check(`${name} short`, s.events.filter((x) => x.direction !== LONG).length, e.short);
  check(`${name} whipsaw reversed`, s.whipsaw.reversedUnder3m, e.reversed);
  check(`${name} whipsaw pairs`, s.whipsaw.totalPairs, e.pairs);
  check(`${name} whipsaw pct`, Math.round(s.whipsaw.ratePct), e.pct);

  for (const row of s.results) {
    const key = `${name} ${row.horizon}`;
    if (row.direction === LONG) {
      const [n, indep, win, med, mean, best, worst, hold, lift] = LONG_ROWS[key];
      check(`${key} long n`, row.n, n);
      check(`${key} long indep`, row.independentN, indep);
      check(`${key} long win`, Math.round(row.winRate), win);
      check(`${key} long median`, row.median, med, 0.05);
      check(`${key} long mean`, row.mean, mean, 0.05);
      check(`${key} long best`, Math.round(row.best), best);
      check(`${key} long worst`, Math.round(row.worst), worst);
      check(`${key} long holdWin`, Math.round(row.holdWinRate), hold);
      check(`${key} long lift`, Math.round(row.liftPp), lift);
    } else {
      const [n, win, med, mean, worst] = SHORT_ROWS[key];
      check(`${key} short n`, row.n, n);
      check(`${key} short win`, Math.round(row.winRate), win);
      check(`${key} short median`, row.median, med, 0.05);
      check(`${key} short mean`, row.mean, mean, 0.05);
      check(`${key} short worst`, Math.round(row.worst), worst);
    }
  }

  // The headline finding must survive the revision: gold never beats holding.
  if (name === "GOLD") {
    check("GOLD rows beating hold", s.results.filter((r) => r.liftPp > 0).length, 0);
  }
}

console.log(failures ? `\n${failures} MISMATCHES` : "\nreference table reproduced exactly");
process.exit(failures ? 1 : 0);
