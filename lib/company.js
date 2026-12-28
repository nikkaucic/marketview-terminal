// Everything the site knows about one name, assembled once, server-side.
//
// Before this, the same company was spread across nine places: the decision
// panel, the data audit, its watchlist row, its "what changed" rows, its
// earnings row, its moves row, its fresh looks, its scorecard, its screen
// row. Each was correct and none was the whole picture. This pulls them
// together, and the company page renders them in the order a decision is
// made: the verdict, the price, the fundamentals, who is positioned, what
// would change our mind, how good the data is, how the call will be graded.

import { benchFrom, callRecord, classifyBook, classifyOne, quotesFromScreen, recordSummary } from "@/lib/simple";
import callBenchmarks from "@/data/call-benchmarks.json";
import scorecards from "@/data/scorecards.json";
import snapshot from "@/data/snapshot.json";
import screen from "@/public/screen.json";

// The grading windows every sealed contract carries, in days from the
// decision date: 30 days, 90 days, six months, one year, three years. Read
// from the record's own schedule rather than assumed -- the dates on the
// track record panel are exactly decision date + these.
export const GRADING_WINDOWS = [
  [30, "30 days"], [90, "90 days"], [180, "6 months"], [365, "1 year"], [1095, "3 years"],
];

const by = (rows, key = "ticker") =>
  Object.fromEntries((rows || []).map((r) => [r[key], r]));

const DECISIONS = by(snapshot.decisions?.rows);
const AUDITS = by(snapshot.dataAudit?.rows);
const WATCH = by(snapshot.watch?.rows);
const WATCHLIST = by(snapshot.watchlist?.rows);
const EARNINGS = by(snapshot.earnings?.rows);
const MOVES = by(snapshot.moves?.rows);
const CARDS = by(scorecards.cards, "asset");
const SCREEN = by(screen.rows.filter((r) => r.ticker));
// The backtest export without its per-name rows: the frame a company page
// needs around the rows it shows for one name -- the survivor sentence, the
// clock, the provenance. Null until the engine has exported a run.
const BACKTEST_BOOK = snapshot.backtest
  ? Object.fromEntries(Object.entries(snapshot.backtest).filter(([k]) => k !== "names"))
  : null;

// Cards without a company behind them: the reference assets, and the sector
// ETFs the sealed names are graded against.
const REFERENCE = { SPX: "S&P 500", GOLD: "Gold", BTC: "Bitcoin" };
const SECTORS = {
  XLY: "Consumer Discretionary", XLP: "Consumer Staples", XLV: "Health Care",
  XLI: "Industrials", XLB: "Materials", XLK: "Technology", XLE: "Energy",
  XLF: "Financials", XLU: "Utilities", XLRE: "Real Estate", XLC: "Communication Services",
};

export function plusDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function allKeys() {
  // Every name with a page: sealed, refused, looked at, carded.
  return Array.from(new Set([
    ...Object.keys(DECISIONS), ...Object.keys(CARDS), ...Object.keys(WATCHLIST),
    ...(snapshot.freshLooks?.rows || []).map((f) => f.ticker),
  ])).sort();
}

export function companyRecord(rawKey) {
  const key = String(rawKey || "").toUpperCase();
  const decision = DECISIONS[key] || null;
  const card = CARDS[key] || null;
  const row = SCREEN[key] || null;
  if (!decision && !card && !row) return null;

  const name = row?.name || decision?.companyName || REFERENCE[key] ||
    (SECTORS[key] ? `${SECTORS[key]} · sector ETF` : null) ||
    (card?.label?.split(" · ")[0]) || key;
  const changes = (snapshot.changes?.rows || []).filter((r) => r.ticker === key);
  const freshLooks = (snapshot.freshLooks?.rows || []).filter((r) => r.ticker === key);
  // An `unavailable` decision has no date; a schedule from it would throw.
  const schedule = decision?.decisionDate
    ? GRADING_WINDOWS.map(([days, label]) => ({
        days, label, due: plusDays(decision.decisionDate, days),
      }))
    : [];
  const today = snapshot.asOf || snapshot.builtAt?.slice(0, 10);
  const context = (card?.components || []).filter(
    (c) => c.kind === "positioning" || c.kind === "sentiment");

  return {
    key, name, today,
    builtAt: snapshot.builtAt,
    decision, audit: AUDITS[key] || null,
    watch: WATCH[key] || null, watchlist: WATCHLIST[key] || null,
    earnings: EARNINGS[key] || null, moves: MOVES[key] || null,
    changes, freshLooks, card, context, row, schedule,
    study: snapshot.indicators,
    judgedHorizon: scorecards.judgedHorizon,
    trackRecord: snapshot.trackRecord?.rows?.[0] || null,
    // The formula replayed on this name's past filings, from the engine's
    // backtest export; a name outside the cohort has null here and the page
    // states the absence. The frame travels separately so every backtest
    // number on the page carries the survivor sentence and the clock.
    backtest: snapshot.backtest?.names?.[key] || null,
    backtestBook: BACKTEST_BOOK,
    isReference: key in REFERENCE,
    isSector: key in SECTORS,
    cohort: snapshot.cohort,
    companies: screen.companies,
    // The state the head must tell truthfully. A name the analysts refused
    // is not "not yet judged"; a name they looked at after a move and refused
    // is not either. The home page links here with one of these words, and
    // this page must not contradict it.
    state: decision ? "sealed"
      : (WATCHLIST[key]?.decision === "REFUSED") ? "refused"
      : freshLooks.length ? "looked"
      : (key in REFERENCE) ? "reference"
      : (key in SECTORS) ? "sector"
      : "unjudged",
  };
}

export function bookSnapshot() {
  return snapshot;
}

export function bookScorecards() {
  return scorecards;
}

// The simple terminal's view of the book: today's lists and the call record,
// computed once per server process from the same snapshot every page reads.
// Screen quotes fill in prices and names only where the snapshot has none.
let SIMPLE = null;
function simple() {
  if (!SIMPLE) {
    const quotes = quotesFromScreen(screen);
    const book = classifyBook(snapshot, quotes);
    const record = callRecord(snapshot, quotes, benchFrom(callBenchmarks, scorecards));
    SIMPLE = { quotes, book, record, summary: recordSummary(snapshot, record) };
  }
  return SIMPLE;
}

export function todayBook() {
  return simple().book;
}

export function callHistory() {
  const { record, summary } = simple();
  return { rows: record, summary };
}

/** Today's call on one name, as the front page shows it; null if none. */
export function tickerCall(key) {
  return classifyOne(snapshot, simple().quotes, key);
}
