// Acceptance test: the JS port must reproduce the reference table exactly.
//
// Run with:  node lib/crossover.test.mjs
//
// Imports by relative path, not the @/ alias: the alias resolves through Next's
// bundler and bare node cannot see it.
import { buildCrossoverStudy, LONG } from "./crossover.js";
import { getDailyCloses } from "./prices.js";

const EVENTS = {
  GOLD: { crossings: 88, long: 44, short: 44, reversed: 76, pairs: 87 },
  BTC: { crossings: 68, long: 34, short: 34, reversed: 58, pairs: 67 },
};

// direction, horizon -> [n, indep, win, median, mean, best, worst, holdWin, lift]
const LONG_ROWS = {
  "GOLD 3m": [42, 13, 60, 1.9, 1.4, 13, -9, 65, -6],
  "GOLD 6m": [42, 10, 69, 3.6, 5.4, 28, -4, 74, -5],
  "GOLD 12m": [42, 6, 60, 2.8, 6.5, 39, -8, 75, -15],
  "BTC 3m": [33, 14, 67, 17.4, 18.6, 121, -29, 59, 8],
  "BTC 6m": [33, 11, 55, 18.6, 15.4, 125, -59, 64, -9],
  "BTC 12m": [30, 6, 43, -16.1, 42.5, 509, -66, 70, -27],
};
const SHORT_ROWS = {
  "GOLD 3m": [43, 44, -1.1, -1.5, -17],
  "GOLD 6m": [42, 36, -2.5, -5.2, -33],
  "GOLD 12m": [42, 33, -3.4, -7.1, -39],
  "BTC 3m": [34, 29, -12.7, -13.9, -57],
  "BTC 6m": [34, 50, -3.9, -12.7, -124],
  "BTC 12m": [30, 63, 17.1, -31.5, -544],
};

let failures = 0;
function check(label, got, want, tol = 0) {
  const ok = tol ? Math.abs(got - want) <= tol : got === want;
  if (!ok) {
    failures += 1;
    console.log(`  FAIL ${label}: got ${got}, want ${want}`);
  }
}

// The reference span, so the numbers are comparable. `range` cannot express it,
// so the rows are trimmed after fetching.
function trim(rows) {
  return rows.filter((r) => r.date >= "2015-09-04" && r.date <= "2026-09-04");
}

for (const [name, symbol, barsPerYear] of [
  ["GOLD", "GC=F", 252],
  ["BTC", "BTC-USD", 365],
]) {
  const rows = trim(await getDailyCloses(symbol, "12y"));
  const s = buildCrossoverStudy(rows, { asset: name, barsPerYear });
  const e = EVENTS[name];

  console.log(`\n${name}: ${s.span.bars} bars ${s.span.from} -> ${s.span.to}`);
  check(`${name} crossings`, s.events.length, e.crossings);
  check(`${name} long`, s.events.filter((x) => x.direction === LONG).length, e.long);
  check(`${name} short`, s.events.filter((x) => x.direction !== LONG).length, e.short);
  check(`${name} whipsaw reversed`, s.whipsaw.reversedUnder3m, e.reversed);
  check(`${name} whipsaw pairs`, s.whipsaw.totalPairs, e.pairs);
  check(`${name} whipsaw pct`, Math.round(s.whipsaw.ratePct), 87);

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
}

console.log(failures ? `\n${failures} MISMATCHES` : "\nreference table reproduced exactly");
process.exit(failures ? 1 : 0);
