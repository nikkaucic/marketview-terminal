// The 200-day crossover study.
//
// When price crosses its own 200-day moving average and you enter in the
// direction of the cross, how often are you in profit at 3, 6 and 12 months --
// and how does that compare to having done nothing at all?
//
// ## The one rule that makes this safe to look at
//
// Every signal statistic is carried beside the same statistic for buy-and-hold.
// Measured alone the crossover looks respectable: 69% of gold's six-month long
// entries were profitable. Measured against holding gold over the same six
// months, which won 74%, it is worse than inactivity.
//
// A row cannot be built without its hold figures -- `summarise` computes both or
// returns null -- and `liftPp` is derived from the two rather than passed in.
// The rule is arithmetic here rather than a note in a style guide.
//
// ## Reference values
//
// Validated against Yahoo daily closes for GC=F and BTC-USD, 2015-09-04 to
// 2026-09-04. Gold: 88 crossings, 44 long, 44 short, 76/87 reversed inside three
// months. BTC: 68 crossings, 34/34, 58/67. Both 87%. Every win rate, median,
// mean, best, worst and hold figure reproduces. `lib/crossover.test.mjs` pins
// the table.

export const DEFAULT_MA_LENGTH = 200;
export const MINIMUM_INDEPENDENT = 5;
export const LONG = "long";
export const SHORT = "short";

// Round halves away from zero. JavaScript's Math.round already does this for
// positives, but it is spelled out because the value that matters -- BTC's
// six-month horizon -- is round(182.5), and getting 182 shifts every figure in
// that row by one bar.
function roundHalfUp(value) {
  return Math.floor(value + 0.5);
}

export function horizonsFor(barsPerYear) {
  return {
    "3m": roundHalfUp(barsPerYear / 4),
    "6m": roundHalfUp(barsPerYear / 2),
    "12m": barsPerYear,
  };
}

// Rolling sum rather than re-summing the window at every index: identical
// output, about 550k fewer additions over a decade of closes.
export function movingAverage(closes, window = DEFAULT_MA_LENGTH) {
  const out = new Array(closes.length).fill(null);
  if (closes.length < window) return out;
  let total = 0;
  for (let i = 0; i < window; i++) total += closes[i];
  out[window - 1] = total / window;
  for (let i = window; i < closes.length; i++) {
    total += closes[i] - closes[i - window];
    out[i] = total / window;
  }
  return out;
}

// Each bar's position is judged against ITS OWN average, not today's.
// Comparing closes[i-1] to ma[i] invents crossings that never happened, and
// every invented crossing then gets scored.
export function findCrossings(closes, averages, dates) {
  const events = [];
  for (let i = 1; i < closes.length; i++) {
    const today = averages[i];
    const yesterday = averages[i - 1];
    if (today == null || yesterday == null) continue;
    const wasAbove = closes[i - 1] > yesterday;
    const nowAbove = closes[i] > today;
    if (wasAbove === nowAbove) continue;
    events.push({
      index: i,
      date: dates ? dates[i] : null,
      direction: nowAbove ? LONG : SHORT,
      entry: closes[i],
    });
  }
  return events;
}

// Null rather than a return measured to the last bar we happen to hold.
// Clamping an unmatured window reports a shorter horizon under this horizon's
// label, and biases everything toward whatever the market did most recently.
export function signedReturn(event, closes, bars) {
  const exitIndex = event.index + bars;
  if (exitIndex >= closes.length) return null;
  const raw = ((closes[exitIndex] - event.entry) / event.entry) * 100;
  return event.direction === LONG ? raw : -raw;
}

// The comparison column: forward return from every eligible bar, not only from
// crossing bars.
export function holdReturns(closes, bars, maLength = DEFAULT_MA_LENGTH) {
  const out = [];
  for (let i = maLength; i < closes.length - bars; i++) {
    out.push(((closes[i + bars] - closes[i]) / closes[i]) * 100);
  }
  return out;
}

// Two crossings ten bars apart, measured over a 252-bar horizon, share 242 bars
// of outcome. They are one piece of evidence about that window, not two.
export function independentCount(events, bars) {
  let last = null;
  let n = 0;
  for (const event of events) {
    if (last === null || event.index - last >= bars) {
      n += 1;
      last = event.index;
    }
  }
  return n;
}

// 87% on both reference assets, and the number to read before any win rate. A
// signal that reverses inside the holding period 87% of the time is not
// describing a trend.
export function whipsawRate(events, bars) {
  let reversed = 0;
  for (let i = 0; i + 1 < events.length; i++) {
    if (events[i + 1].index - events[i].index < bars) reversed += 1;
  }
  return { reversed, pairs: Math.max(0, events.length - 1) };
}

// The two middle values averaged when the count is even, not the upper one.
// Taking the upper middle reproduced every count, win rate, mean, best, worst
// and hold figure in the reference table and got nine of twelve medians wrong --
// gold's 3m long read +2.30% against a reference +1.9%. The medians are the
// figures this panel leads with, so the definition is the whole difference
// between a correct row and a confident wrong one.
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function logChoose(n, k) {
  let total = 0;
  for (let i = 1; i <= k; i++) total += Math.log(n - k + i) - Math.log(i);
  return total;
}

// Exact two-sided binomial, not a normal approximation. The independent counts
// here are often under fifteen, which is exactly where the approximation
// misreports -- and always in the direction of making a result look stronger.
// Computed in logs so the factorials do not overflow.
export function binomialTwoSided(successes, trials, probability) {
  if (trials <= 0) return 1;
  const p = Math.min(Math.max(probability, 1e-12), 1 - 1e-12);
  const pmf = (k) =>
    Math.exp(logChoose(trials, k) + k * Math.log(p) + (trials - k) * Math.log(1 - p));
  const observed = pmf(successes);
  let total = 0;
  for (let k = 0; k <= trials; k++) {
    const density = pmf(k);
    if (density <= observed * (1 + 1e-9)) total += density;
  }
  return Math.min(1, total);
}

function verdictFor({ independentN, pValue, beatsHolding }) {
  if (independentN < MINIMUM_INDEPENDENT) return "untestable";
  if (pValue >= 0.05) return "not significant";
  // A two-sided test fires in both tails. Gold's short entries are significant
  // AGAINST the strategy -- 36% against a 74% hold baseline -- and reporting
  // that with the same word as a win would be the panel's own version of the
  // failure it exists to prevent.
  return beatsHolding
    ? "significantly better than holding"
    : "significantly WORSE than holding";
}

function summarise(direction, horizon, bars, events, closes, maLength) {
  const matured = events
    .map((event) => ({ event, r: signedReturn(event, closes, bars) }))
    .filter((row) => row.r !== null);
  if (matured.length === 0) return null;

  const returns = matured.map((row) => row.r);
  const hold = holdReturns(closes, bars, maLength);
  if (hold.length === 0) return null;

  const winRate = (100 * returns.filter((r) => r > 0).length) / returns.length;
  const holdWinRate = (100 * hold.filter((r) => r > 0).length) / hold.length;
  const independentN = independentCount(
    matured.map((row) => row.event),
    bars
  );

  // Tested on the independent count against the hold rate, never against 0.5.
  // The question is not "did it beat a coin", it is "did it beat doing nothing".
  const pValue = independentN
    ? binomialTwoSided(
        roundHalfUp((winRate / 100) * independentN),
        independentN,
        holdWinRate / 100
      )
    : 1;

  const liftPp = winRate - holdWinRate;
  const beatsHolding = liftPp > 0;

  return {
    direction,
    horizon,
    bars,
    n: returns.length,
    independentN,
    winRate,
    median: median(returns),
    mean: returns.reduce((a, b) => a + b, 0) / returns.length,
    best: Math.max(...returns),
    worst: Math.min(...returns),
    holdWinRate,
    holdMedian: median(hold),
    liftPp,
    beatsHolding,
    testable: independentN >= MINIMUM_INDEPENDENT,
    pValue,
    verdict: verdictFor({ independentN, pValue, beatsHolding }),
  };
}

// barsPerYear is load-bearing and has no default: 252 for an exchange calendar,
// 365 for a market that never closes. Using 252 for BTC makes "twelve months"
// mean about eight and a half, and every number shifts silently.
export function buildCrossoverStudy(rows, { asset, barsPerYear, maLength = DEFAULT_MA_LENGTH }) {
  if (!barsPerYear) throw new Error(`${asset}: barsPerYear is required (252 or 365)`);

  const closes = rows.map((row) => row.close);
  const dates = rows.map((row) => row.date);
  const windows = horizonsFor(barsPerYear);
  const needed = maLength + Math.max(...Object.values(windows)) + 30;
  if (closes.length < needed) {
    throw new Error(
      `${asset}: ${closes.length} closes, and this study needs at least ${needed} ` +
        `before any row would mean anything`
    );
  }

  const averages = movingAverage(closes, maLength);
  const events = findCrossings(closes, averages, dates);

  const results = [];
  for (const direction of [LONG, SHORT]) {
    const side = events.filter((event) => event.direction === direction);
    for (const [horizon, bars] of Object.entries(windows)) {
      const row = summarise(direction, horizon, bars, side, closes, maLength);
      if (row) results.push(row);
    }
  }

  const average = [...averages].reverse().find((a) => a != null);
  const price = closes[closes.length - 1];
  const lastCross = events.length ? events[events.length - 1] : null;

  return {
    asset,
    barsPerYear,
    maLength,
    span: { from: dates[0], to: dates[dates.length - 1], bars: closes.length },
    price,
    ma200: average,
    pctFromMA: (price / average - 1) * 100,
    side: price > average ? "above" : "below",
    distanceToCrossPct: (average / price - 1) * 100,
    lastCross: lastCross
      ? {
          date: lastCross.date,
          direction: lastCross.direction,
          entry: lastCross.entry,
          barsSince: closes.length - 1 - lastCross.index,
          openReturnPct:
            lastCross.direction === LONG
              ? ((price - lastCross.entry) / lastCross.entry) * 100
              : -((price - lastCross.entry) / lastCross.entry) * 100,
        }
      : null,
    whipsaw: (() => {
      const { reversed, pairs } = whipsawRate(events, windows["3m"]);
      return { reversedUnder3m: reversed, totalPairs: pairs, ratePct: pairs ? (100 * reversed) / pairs : 0 };
    })(),
    results,
    events: events.map((event) => ({
      date: event.date,
      direction: event.direction,
      entry: event.entry,
      r3m: signedReturn(event, closes, windows["3m"]),
      r6m: signedReturn(event, closes, windows["6m"]),
      r12m: signedReturn(event, closes, windows["12m"]),
    })),
  };
}
