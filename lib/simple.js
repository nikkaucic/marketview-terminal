// The simple terminal: what to buy now, what to wait for, what to sell or
// avoid -- and how the past calls did.
//
// Everything here is a pure function of the snapshot the engine exports (plus,
// optionally, the screen's quotes for names the snapshot does not price). No
// file reads, no clock: the caller passes both in, so the node test can run it
// against the real snapshot and get exactly what the page shows.
//
// ## The one rule that matters
//
// A name is classified by its LATEST view, not by the verdict sealed on the
// day it was judged. The latest view is the newer of
//   - the sealed decision (decisionDate), and
//   - the newest fresh look that actually returned a verdict (lookedOn).
// A fresh look that failed (no verdict) is not a view; it does not count.
// Once the export carries the engine's nightly ledger (>= HOLD_NIGHTS nights
// for a name), the latest view is instead the five-night-stable nightly label
// (see stableLabel). Until then nothing below changes.
//
// That is the fix for the old "Buy today" tile, which listed PEP and PG because
// they were sealed BUY on 6 Sep -- although later fresh looks said NO_ACTION
// for PEP (9 Oct) and AVOID for PG (24 Oct), and PG has since run past its
// base-case target. Sealed verdicts stay on the record page as historical
// facts; they just do not decide today's lists on their own.

export const LISTS = ["buy", "wait", "sell", "avoid", "unclear"];

export const LIST_LABEL = {
  buy: "Buy now",
  wait: "Wait for a lower price",
  sell: "Sell / exit",
  avoid: "Avoid",
  unclear: "No clear call",
};

// Conviction the engine needs before it will act (see watch.refusedBecause).
const ACT_AT = 40;
// A fresh look older than this is called out as stale on the front page.
export const STALE_LOOK_DAYS = 14;

// ## Outside the model's range (record review, 17 Dec 2026, proposal 5)
//
// A base-case value more than twice the price, or under half of it, is not a
// forecast the model has earned: in the 11-year replay, where this applies the
// base target beat "price unchanged" only 11% of the time at one year. Nor is a
// target that sits on the engine's own bound (core/finance/scenario_builder.py,
// IMPLAUSIBLE_TARGET_MULTIPLE = 4: every target is clamped to between a quarter
// and four times the price it was built from) -- BMY's base and bull are both
// the 4x cap. The flag sits BESIDE the label; it does not change the list. The
// review recommends deciding on replacing labels only after the valuation
// variants are tested (its proposal 4).
export const RANGE_HIGH = 2;
export const RANGE_LOW = 0.5;
export const TARGET_BOUND = 4;
const BOUND_TOL = 0.005; // within 0.5% of the bound counts as "on" it
export const RANGE_LABEL = "Outside model range";

// ## Five-night stability (hysteresis)
//
// The engine's nightly ledger changed label 147 times in 82 nights, 140 of them
// from 7 names sitting within a few points of a threshold. A label shown here
// changes only once the new one has held for this many nights in a row.
export const HOLD_NIGHTS = 5;

// ## The chance baseline for the hit rate
//
// From the pre-registration (engine docs/threshold-prospective-v2.md, using
// core/evaluation/nullmodel.py): on the simulated universe a stock beats its
// sector fund with probability 0.431. So an AVOID is "right" 56.9% of the time
// by luck alone (the typical stock trails its sector), a BUY 43.1%. The
// baseline for a mix is the weighted average over the graded checks; for this
// cohort's mostly-avoid mix it is 55.7%.
export const P_BEAT_SECTOR = 0.431;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** "2026-09-06" -> "Sep 6" (year added when it differs from `refYear`). */
export function niceDate(iso, refYear) {
  if (!iso || typeof iso !== "string") return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  const base = `${MONTHS[m - 1]} ${d}`;
  return refYear && String(y) === String(refYear) ? base : `${base}, ${y}`;
}

export function money(v) {
  const n = num(v);
  if (n == null) return "—";
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Signed percent from a fraction: 0.123 -> "+12.3%". */
export function signedPct(frac, digits = 1) {
  const n = num(frac);
  if (n == null) return "—";
  const s = (n * 100).toFixed(digits);
  return `${n > 0 ? "+" : ""}${s}%`;
}

export function daysBetween(a, b) {
  const ta = Date.parse(`${String(a).slice(0, 10)}T00:00:00Z`);
  const tb = Date.parse(`${String(b).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return null;
  return Math.round((tb - ta) / 864e5);
}

/**
 * "PROCTER & GAMBLE Co" -> "Procter & Gamble". Names on the screen are the
 * SEC's registrant names, mostly upper case with a legal suffix. Readable
 * beats official on the front page; the company page keeps the full name.
 */
// Registrant names that no rule turns into the name people use.
const NAME_FIX = {
  MCD: "McDonald's", JPM: "JPMorgan Chase", PEP: "PepsiCo", KO: "Coca-Cola",
  ORLY: "O'Reilly Automotive", TMUS: "T-Mobile US", DE: "Deere", MRK: "Merck",
  SHW: "Sherwin-Williams", DIS: "Walt Disney", COST: "Costco", T: "AT&T",
  ABBV: "AbbVie", PG: "Procter & Gamble", GOOGL: "Alphabet", NVDA: "Nvidia",
  LOW: "Lowe's", CL: "Colgate-Palmolive", WDC: "Western Digital", AMD: "AMD",
  UPS: "UPS", HD: "Home Depot", TMO: "Thermo Fisher", BMY: "Bristol-Myers Squibb",
};

export function prettyName(raw, ticker) {
  if (ticker && NAME_FIX[ticker]) return NAME_FIX[ticker];
  if (!raw || typeof raw !== "string") return ticker || "";
  let s = raw.trim().replace(/\s*\/[A-Z]{2,3}\/?$/i, "").replace(/\/$/, "");
  const SUFFIX = /[,]?\s+(INC\.?|INCORPORATED|CORP\.?|CORPORATION|CO\.?|COMPANY|COMPANIES|PLC|LTD\.?|LIMITED|N\.?V\.?|S\.?A\.?|HOLDINGS?|GROUP|&)$/i;
  for (let i = 0; i < 3; i++) s = s.replace(SUFFIX, "");
  s = s.replace(/^THE\s+/i, "");
  if (s !== s.toUpperCase()) return s; // already mixed case: trust it
  return s.split(/(\s+|-)/).map((w) => {
    if (/^\s+$|^-$/.test(w)) return w;
    if (w.includes("&") && w.length <= 5) return w; // AT&T, S&P
    if (/^(OF|AND|FOR)$/.test(w)) return w.toLowerCase();
    return w.charAt(0) + w.slice(1).toLowerCase();
  }).join("");
}

const PLAIN_VERDICT = {
  BUY: "buy", WAIT: "wait", AVOID: "avoid", NO_ACTION: "take no action",
  HOLD: "hold", SELL: "sell", REDUCE: "reduce", REFUSED: "could not value it",
};
export const plainVerdict = (v) => PLAIN_VERDICT[v] || (v ? String(v).toLowerCase() : "no verdict");

/** Shorten an engine error into a plain clause for the freshness line. */
export function plainLookFailure(text) {
  const t = String(text || "");
  if (/credit balance is too low/i.test(t)) return "the AI service account ran out of credit";
  if (/InsufficientHistory/i.test(t)) return "not enough history to build the scenarios";
  if (/FredError/i.test(t)) return "an interest-rate feed (FRED) failed";
  const body = t.replace(/^[A-Za-z]+(Error|Refused|Unavailable):\s*/, "").split(/(?<=[.!?])\s/)[0] || t;
  const cut = body.length > 120 ? `${body.slice(0, 117).trimEnd()}…` : body;
  return cut.replace(/[.]+$/, "");
}

function baseTarget(decision) {
  const base = (decision?.scenarios || []).find((s) => s?.name === "base");
  return num(base?.targetPrice);
}

function targetsOf(decision) {
  const out = { bear: null, base: null, bull: null };
  for (const s of decision?.scenarios || []) if (s?.name in out) out[s.name] = num(s.targetPrice);
  return out;
}

const times = (x) => (x >= 10 ? x.toFixed(0) : x >= 1 ? x.toFixed(1) : x.toFixed(2));

/**
 * Is this name outside the range the valuation model can be trusted in?
 *
 *   targets   { bear, base, bull } prices
 *   price     today's price (the base-case ratio is read against this)
 *   boundRef  the price the targets were built from (the 4x / 0.25x bounds are
 *             multiples of it); defaults to `price`
 *
 * Returns null when there is no base target or no price to judge by, else
 * { outside, ratio, onBound: [names], reasons: [plain clauses], note }.
 */
export function modelRange(targets, price, boundRef = price) {
  const t = targets || {};
  const p = num(price);
  const base = num(t.base);
  if (p == null || p <= 0 || base == null) return null;
  const ratio = base / p;
  const ref = num(boundRef) ?? p;
  const onBound = [];
  for (const name of ["bear", "base", "bull"]) {
    const v = num(t[name]);
    if (v == null || !(ref > 0)) continue;
    const hi = TARGET_BOUND * ref, lo = ref / TARGET_BOUND;
    if (Math.abs(v / hi - 1) <= BOUND_TOL) onBound.push({ name, side: "cap" });
    else if (Math.abs(v / lo - 1) <= BOUND_TOL) onBound.push({ name, side: "floor" });
  }
  const reasons = [];
  if (ratio > RANGE_HIGH) reasons.push(`its base-case value is ${times(ratio)} times today's price`);
  else if (ratio < RANGE_LOW) reasons.push(`its base-case value is ${times(ratio)} times today's price (under half)`);
  if (onBound.length) {
    const names = onBound.map((b) => b.name);
    const list = names.length === 1 ? `the ${names[0]} case` : `the ${names.slice(0, -1).join(", ")} and ${names.at(-1)} cases`;
    const caps = onBound.filter((b) => b.side === "cap").length;
    const where = caps === onBound.length ? `the model's ${TARGET_BOUND}x cap`
      : caps === 0 ? `the model's floor (a quarter of the price)` : "the model's limits";
    reasons.push(`${list} ${names.length === 1 ? "sits" : "sit"} on ${where}`);
  }
  const outside = reasons.length > 0;
  return {
    outside, ratio, onBound: onBound.map((b) => b.name), reasons,
    note: outside
      ? `Outside the model's range: ${reasons.join(", and ")}. Treat its value as a rough guess, not a target.`
      : null,
  };
}

/**
 * Five-night stability. `history` is one label per night, oldest first:
 * [{ night: "2026-12-10", label: "AVOID" }, ...]. The shown label starts as the
 * first night's and changes only when a different label has held for `hold`
 * nights in a row; it then counts as shown from the first of those nights.
 *
 * Returns null when there are fewer than `hold` nights (not enough history to
 * apply the rule -- the caller falls back to its old source). Otherwise
 * { label, since, nights, latest, pending }, where `pending` is the newer label
 * still building its run ({ label, nights }) or null.
 */
export function stableLabel(history, hold = HOLD_NIGHTS) {
  const h = (history || []).filter((x) => x && x.night && x.label)
    .slice().sort((a, b) => String(a.night).localeCompare(String(b.night)));
  if (h.length < hold) return null;
  let shown = h[0].label, since = h[0].night;
  let run = null; // { label, start, n }
  for (const x of h.slice(1)) {
    if (x.label === shown) { run = null; continue; }
    if (run && run.label === x.label) run.n += 1;
    else run = { label: x.label, start: x.night, n: 1 };
    if (run.n >= hold) { shown = run.label; since = run.start; run = null; }
  }
  const latest = h.at(-1);
  return {
    label: shown, since, nights: h.length, latest: latest.label, latestNight: latest.night,
    pending: run ? { label: run.label, nights: run.n } : null,
  };
}

/** Ledger label words -> the verdict words the rest of this file uses. */
function ledgerVerdict(label) {
  const v = String(label || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  return v === "REFUSAL" ? "REFUSED" : v || null;
}

function byTicker(rows) {
  const out = {};
  for (const r of rows || []) if (r && r.ticker) out[r.ticker] = r;
  return out;
}

/**
 * Index the snapshot once. Everything downstream reads from this.
 * `quotes` is an optional { TICKER: { price, date, name } } from the screen,
 * used only where the snapshot itself has no price or name for a ticker.
 */
export function indexSnapshot(snapshot, quotes = {}) {
  const s = snapshot || {};
  const decisions = byTicker(s.decisions?.rows);
  const moves = byTicker(s.moves?.rows);
  const watch = byTicker(s.watch?.rows);
  const watchlist = byTicker(s.watchlist?.rows);
  const looksBy = {};
  for (const f of s.freshLooks?.rows || []) {
    if (!f?.ticker) continue;
    (looksBy[f.ticker] ||= []).push(f);
  }
  for (const k of Object.keys(looksBy)) {
    looksBy[k].sort((a, b) => String(a.lookedOn).localeCompare(String(b.lookedOn)));
  }
  const marksBy = {};
  for (const m of s.trackRecord?.rows?.[0]?.resolved || []) {
    if (!m?.ticker) continue;
    (marksBy[m.ticker] ||= []).push(m);
  }
  for (const k of Object.keys(marksBy)) marksBy[k].sort((a, b) => (a.windowDays || 0) - (b.windowDays || 0));

  // The engine's nightly ledger, one row per name per night, if the export
  // carries it (it does not yet; see stableLabel and the Guide). Accepted row:
  //   { ticker, observedOn, label, price?, bearTarget?, baseTarget?, bullTarget? }
  const ledgerBy = {};
  for (const r of s.ledger?.rows || []) {
    const night = r?.observedOn || r?.night || r?.date;
    const label = ledgerVerdict(r?.label ?? r?.decision);
    if (!r?.ticker || !night || !label) continue;
    (ledgerBy[r.ticker] ||= []).push({ ...r, night: String(night).slice(0, 10), label });
  }
  for (const k of Object.keys(ledgerBy)) ledgerBy[k].sort((a, b) => a.night.localeCompare(b.night));

  const pricedOn = (s.moves?.rows || []).map((m) => m.pricedOn).filter(Boolean).sort().at(-1) || null;
  const asOf = s.asOf || (s.builtAt ? String(s.builtAt).slice(0, 10) : null);

  function priceNow(t) {
    const m = moves[t];
    if (num(m?.price) != null) return { price: m.price, date: m.pricedOn || pricedOn };
    const w = watch[t];
    if (num(w?.price) != null) return { price: w.price, date: pricedOn };
    const q = quotes[t];
    if (num(q?.price) != null) return { price: q.price, date: q.date || null };
    return { price: null, date: null };
  }

  const name = (t) =>
    prettyName(quotes[t]?.name || decisions[t]?.companyName || null, t) || t;

  return { s, decisions, moves, watch, watchlist, looksBy, marksBy, ledgerBy, pricedOn, asOf, priceNow, name };
}

/** The five-night-stable nightly view on a ticker, or null if history is short. */
export function nightlyView(idx, t) {
  const h = idx.ledgerBy?.[t] || [];
  const st = stableLabel(h);
  if (!st) return null;
  const last = h.at(-1);
  // The newest night that carried the shown label: its targets go with it.
  const basis = [...h].reverse().find((x) => x.label === st.label) || last;
  return {
    verdict: st.label, date: st.since, source: "nightly",
    conviction: num(basis.conviction), priceAtView: num(basis.price),
    heldSince: st.since, nights: st.nights, lastNight: st.latestNight, pending: st.pending,
    targets: { bear: num(basis.bearTarget), base: num(basis.baseTarget), bull: num(basis.bullTarget) },
    targetsPrice: num(basis.price),
  };
}

/**
 * The newest view on a ticker. When the export carries at least HOLD_NIGHTS
 * nights of the engine's ledger for it, that is the five-night-stable nightly
 * label. Otherwise: the sealed decision or a fresh look that returned a
 * verdict, whichever is newer.
 */
export function latestView(idx, t) {
  const nightly = nightlyView(idx, t);
  if (nightly) return nightly;
  const sealed = idx.decisions[t];
  const looks = (idx.looksBy[t] || []).filter((f) => f.decision);
  const look = looks.at(-1) || null;
  const sealedView = sealed?.decision && sealed.decisionDate
    ? { verdict: sealed.decision, date: sealed.decisionDate, source: "sealed",
        conviction: num(sealed.conviction), priceAtView: num(sealed.entryPrice) }
    : null;
  const lookView = look
    ? { verdict: look.decision, date: look.lookedOn, source: "fresh",
        conviction: num(look.conviction), priceAtView: num(look.price),
        changedItsMind: !!look.changedItsMind, promptedBy: look.promptedBy || null }
    : null;
  if (lookView && (!sealedView || String(lookView.date) >= String(sealedView.date))) return lookView;
  return sealedView;
}

function everSaidBuy(idx, t, view) {
  if (idx.decisions[t]?.decision === "BUY") return { date: idx.decisions[t].decisionDate, source: "sealed" };
  const earlier = (idx.looksBy[t] || []).filter(
    (f) => f.decision === "BUY" && (!view || f.lookedOn !== view.date || view.source !== "fresh"));
  const first = earlier[0];
  return first ? { date: first.lookedOn, source: "fresh" } : null;
}

/**
 * Classify one ticker. Returns a row for exactly one of the five lists.
 *
 * Rules, in order (documented word for word in the Guide):
 *  1. No view at all (never judged, or every look failed) -> unclear.
 *  2. Latest view BUY:
 *       price at or above the base-case value       -> sell  (upside used up)
 *       price below the base-case value             -> buy
 *       no base-case value, price not above the price
 *       when the buy was said                       -> buy
 *       otherwise (no price, or risen with no value) -> unclear
 *  3. We said BUY before (sealed or fresh look) and the latest view is anything
 *     else                                          -> sell  (turned against it)
 *  4. Latest view AVOID                             -> avoid
 *  5. Latest view WAIT with a buy-below price       -> wait  (flagged when the
 *     price is already at or under it: a fresh look is due before acting)
 *  6. Everything else (WAIT with no usable buy-below price, NO_ACTION,
 *     refused)                                      -> unclear
 */
export function classifyTicker(idx, t) {
  const sealed = idx.decisions[t] || null;
  const view = latestView(idx, t);
  const { price, date: priceDate } = idx.priceNow(t);
  const nightlyTargets = view?.source === "nightly" && view.targets?.base != null;
  const target = nightlyTargets ? view.targets.base : baseTarget(sealed);
  const range = nightlyTargets
    ? modelRange(view.targets, price, view.targetsPrice ?? price)
    : sealed ? modelRange(targetsOf(sealed), price, num(sealed.entryPrice) ?? price) : null;
  const w = idx.watch[t];
  const trigger = num(w?.triggerPrice);
  const yr = idx.asOf?.slice(0, 4);
  const d = (iso) => niceDate(iso, yr);
  const looks = idx.looksBy[t] || [];
  const lastAttempt = looks.at(-1) || null;

  const row = {
    ticker: t,
    name: idx.name(t),
    list: "unclear",
    why: "",
    price, priceDate,
    keyPrice: null, keyLabel: null,
    awayPct: null, // (keyPrice - price) / price, signed
    viewDate: view?.date || null,
    viewVerdict: view?.verdict || null,
    viewSource: view?.source || null,
    sealedVerdict: sealed?.decision || null,
    sealedDate: sealed?.decisionDate || null,
    conviction: view?.conviction ?? null,
    flag: null,
    // Outside the model's range: shown beside the label, never instead of it.
    outsideRange: !!range?.outside,
    rangeNote: range?.outside ? range.note : null,
    rangeRatio: range?.ratio ?? null,
    // Five-night stability, when the nightly ledger is in the export.
    heldSince: view?.source === "nightly" ? view.heldSince : null,
    pendingLabel: view?.source === "nightly" ? view.pending : null,
    lastAttempt: lastAttempt?.lookedOn || null,
  };
  const setKey = (value, label) => {
    row.keyPrice = value;
    row.keyLabel = value == null ? null : label;
    row.awayPct = value != null && price ? (value - price) / price : null;
  };
  const viewPhrase = view
    ? view.source === "fresh"
      ? `A fresh look on ${d(view.date)}`
      : view.source === "nightly"
        ? `The nightly check (steady since ${d(view.date)})`
        : `Sealed on ${d(view.date)}`
    : "";

  // 1. No view.
  if (!view) {
    const refused = idx.watchlist[t]?.decision === "REFUSED";
    row.why = refused
      ? "The analysts declined to judge it, so there is no call."
      : lastAttempt?.refused
        ? `Looked at on ${d(lastAttempt.lookedOn)}, but no verdict came back (${plainLookFailure(lastAttempt.refused)}).`
        : "Not judged yet.";
    row.viewDate = refused ? null : lastAttempt?.lookedOn || null;
    return row;
  }

  const wasBuy = everSaidBuy(idx, t, view);

  // 2. Latest view says buy.
  if (view.verdict === "BUY") {
    const from = view.source === "fresh" && sealed?.decision && sealed.decision !== "BUY"
      ? ` changed the sealed ${plainVerdict(sealed.decision)} to buy`
      : " said buy";
    if (target != null && price != null && price >= target) {
      row.list = "sell";
      setKey(target, "base-case value");
      row.why = `${viewPhrase}${from}, but the price has since passed the base-case value — the expected upside is used up.`;
      return row;
    }
    if (target != null && price != null) {
      row.list = "buy";
      setKey(target, "base-case value");
      const up = Math.round(((target - price) / price) * 100);
      const src = view.source === "fresh" && sealed ? ` (from the ${d(sealed.decisionDate)} contract)` : "";
      // Outside the model's range the value is a rough guess, so no precise
      // upside figure is quoted (it read as a confident +300%).
      row.why = row.outsideRange
        ? `${viewPhrase}${from}. The base-case value${src} is far above today's price but outside the model's range: a rough guess, not a target.`
        : `${viewPhrase}${from}. The base-case value${src} is ${up}% above today's price.`;
      // The range flag (shown as a badge) supersedes the old "very large gap"
      // note; keep the note only for a big gap still inside the range.
      if (up > 100 && !row.outsideRange) row.flag = "very large gap: treat the value as rough";
      return row;
    }
    if (target == null && price != null && view.priceAtView != null && price <= view.priceAtView) {
      row.list = "buy";
      setKey(view.priceAtView, "price when called");
      const prompt = view.promptedBy && /^screen/i.test(view.promptedBy) ? " (found by the screen)" : "";
      row.why = `${viewPhrase}${prompt}${from}. No value on record; the price is ${Math.round(((view.priceAtView - price) / view.priceAtView) * 100)}% below where that buy was made.`;
      row.flag = "no sealed contract — an opinion, not on the record";
      return row;
    }
    row.why = price == null
      ? `${viewPhrase}${from}, but there is no current price to check it against.`
      : `${viewPhrase}${from}, but there is no base-case value on record and the price has risen since.`;
    return row;
  }

  // 3. We said buy before; the latest view no longer does.
  if (wasBuy) {
    row.list = "sell";
    setKey(target, "base-case value");
    const turned = view.source === "fresh"
      ? `a fresh look on ${d(view.date)} said ${plainVerdict(view.verdict)}`
      : `the latest view says ${plainVerdict(view.verdict)}`;
    const past = target != null && price != null && price >= target
      ? ` The price (${money(price)}) is also above the base-case value (${money(target)}).`
      : "";
    row.why = `${wasBuy.source === "sealed" ? "Sealed as a buy" : "Called a buy"} on ${d(wasBuy.date)}, but ${turned}.${past}`;
    return row;
  }

  // 4. Avoid.
  if (view.verdict === "AVOID") {
    row.list = "avoid";
    if (trigger != null) setKey(trigger, "worth a look below");
    else setKey(target, "base-case value");
    const conv = view.conviction;
    let reason;
    if (view.source === "fresh" && !sealed) reason = `${viewPhrase} said avoid.`;
    else if (conv != null && conv < ACT_AT) reason = `Avoid: the case is too uncertain to act on (conviction ${conv} of 100).`;
    else if (target != null && price != null && target < price) reason = `Costs more than the case says it is worth (base-case value ${money(target)}).`;
    else reason = "The analysts' risk-weighted case says avoid at this price.";
    if (view.source === "fresh" && sealed) reason += ` Confirmed by a fresh look on ${d(view.date)}.`;
    row.why = reason;
    return row;
  }

  // 5. Wait, with a price to wait for.
  if (view.verdict === "WAIT" && trigger != null) {
    row.list = "wait";
    setKey(trigger, "buy below");
    if (price != null && price <= trigger) {
      row.flag = "at its buy-below price";
      row.why = `Now under its buy-below price (${money(trigger)}). A fresh look is due before acting.`;
    } else {
      row.why = `Worth owning below ${money(trigger)} — needs a ${Math.round(((price - trigger) / price) * 100)}% fall.`;
    }
    if (view.source === "fresh") row.why += ` Wait confirmed by a fresh look on ${d(view.date)}.`;
    return row;
  }

  // 6. No clear call.
  setKey(target, "base-case value");
  if (view.verdict === "NO_ACTION") {
    row.why = `${viewPhrase} said take no action${sealed ? ` (it was sealed ${plainVerdict(sealed.decision)})` : ""}.`;
  } else if (view.verdict === "WAIT") {
    const why = String(w?.refusedBecause || "");
    const conv = view.conviction;
    if (/conviction/i.test(why) || (conv != null && conv < ACT_AT)) {
      row.why = `Wait, but the case is too uncertain to act on at any price (conviction ${conv ?? "—"} of 100; ${ACT_AT} needed).`;
    } else if (/trigger/i.test(why)) {
      row.why = "Wait, but no sensible buy-below price could be worked out from the case.";
    } else {
      row.why = "Wait, with no price set to wait for.";
    }
  } else if (view.verdict === "REFUSED") {
    row.why = view.source === "nightly"
      ? `The nightly check could not value it (every night since ${d(view.date)}).`
      : `${viewPhrase}: could not value it.`;
  } else {
    row.why = `${viewPhrase} said ${plainVerdict(view.verdict)}.`;
  }
  return row;
}

/** Every ticker the book has a view on, or refused. */
export function bookTickers(idx) {
  return Array.from(new Set([
    ...Object.keys(idx.decisions),
    ...Object.keys(idx.looksBy),
    ...Object.entries(idx.watchlist).filter(([, r]) => r.decision === "REFUSED").map(([t]) => t),
  ])).sort();
}

const SORTERS = {
  // Clean buys first, names outside the model's range after them; freshest
  // view first within each.
  buy: (a, b) => (a.outsideRange - b.outsideRange) || String(b.viewDate).localeCompare(String(a.viewDate)),
  // Closest to its buy-below price first (already-there names lead).
  wait: (a, b) => (b.awayPct ?? -Infinity) - (a.awayPct ?? -Infinity),
  // Newest view first.
  sell: (a, b) => String(b.viewDate).localeCompare(String(a.viewDate)),
  // Names with a "worth a look below" price first, closest first; the rest
  // alphabetically.
  avoid: (a, b) => {
    const ka = a.keyLabel === "worth a look below", kb = b.keyLabel === "worth a look below";
    if (ka !== kb) return ka ? -1 : 1;
    if (ka) return (b.awayPct ?? -Infinity) - (a.awayPct ?? -Infinity);
    return a.ticker.localeCompare(b.ticker);
  },
  unclear: (a, b) => a.ticker.localeCompare(b.ticker),
};

export function freshness(idx) {
  const all = Object.values(idx.looksBy).flat();
  const ok = all.filter((f) => f.decision).map((f) => f.lookedOn).sort();
  const newestOk = ok.at(-1) || null;
  const attempts = all.map((f) => f.lookedOn).sort();
  const newestAttempt = attempts.at(-1) || null;
  const failedSince = all.filter((f) => !f.decision && (!newestOk || f.lookedOn > newestOk));
  const reasons = {};
  for (const f of failedSince) {
    const r = plainLookFailure(f.refused);
    reasons[r] = (reasons[r] || 0) + 1;
  }
  const topReason = Object.entries(reasons).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const ageDays = newestOk && idx.asOf ? daysBetween(newestOk, idx.asOf) : null;
  return {
    builtAt: idx.s.builtAt || null,
    asOf: idx.asOf,
    pricedOn: idx.pricedOn,
    newestFreshLook: newestOk,
    newestAttempt,
    failedSince: failedSince.length,
    failureReason: topReason,
    freshLookAgeDays: ageDays,
    stale: ageDays == null ? true : ageDays > STALE_LOOK_DAYS,
  };
}

/** The whole front page, computed. */
export function classifyBook(snapshot, quotes = {}) {
  const idx = indexSnapshot(snapshot, quotes);
  const lists = Object.fromEntries(LISTS.map((k) => [k, []]));
  for (const t of bookTickers(idx)) {
    const row = classifyTicker(idx, t);
    lists[row.list].push(row);
  }
  for (const k of LISTS) lists[k].sort(SORTERS[k]);
  const counts = Object.fromEntries(LISTS.map((k) => [k, lists[k].length]));
  const outside = Object.fromEntries(LISTS.map((k) => [k, lists[k].filter((r) => r.outsideRange).length]));
  return {
    lists, counts, outside, headline: headline(counts, outside),
    freshness: freshness(idx), stability: stability(idx), asOf: idx.asOf,
  };
}

/**
 * Is the five-night rule in force? Active for a name once the export carries
 * at least HOLD_NIGHTS nights of the nightly ledger for it.
 */
export function stability(idx) {
  const names = Object.entries(idx.ledgerBy || {});
  const covered = names.filter(([, h]) => h.length >= HOLD_NIGHTS).length;
  const nights = new Set(names.flatMap(([, h]) => h.map((x) => x.night))).size;
  return { hold: HOLD_NIGHTS, active: covered > 0, namesCovered: covered, nights };
}

/** One plain sentence: "Nothing to buy now · 3 to wait for · 2 to sell · 22 to avoid". */
export function headline(c, outside = {}) {
  const flaggedBuys = outside.buy || 0;
  const parts = [
    c.buy
      ? `${c.buy} to buy now${flaggedBuys ? ` (${flaggedBuys} outside the model's range)` : ""}`
      : "Nothing to buy now",
    `${c.wait} to wait for`,
    `${c.sell} to sell`,
    `${c.avoid} to avoid`,
  ];
  return parts.join(" · ");
}

/** One ticker's row, for the company page head. Null if the book has no view. */
export function classifyOne(snapshot, quotes, ticker) {
  const idx = indexSnapshot(snapshot, quotes);
  const t = String(ticker || "").toUpperCase();
  if (!bookTickers(idx).includes(t)) return null;
  return classifyTicker(idx, t);
}

/* ---------------------------------------------------------- track record -- */

/**
 * The S&P fund's and the sector fund's price change since a call, on the same
 * closes as the stock's. `bench` is
 *   { at: { "<call date>": { on, SPY, XLK, ... } }, now: { date, SPY, XLK, ... } }
 * (closes at each call date, and the latest closes). Returns nulls for any
 * leg it cannot price on matching dates -- never a guess.
 */
export function benchSince(bench, dec, priceDate) {
  const out = { spySince: null, sectorSince: null, sectorSymbol: null, benchOn: null };
  const at = bench?.at?.[dec?.decisionDate];
  const now = bench?.now;
  if (!at || !now || !now.date || (priceDate && now.date !== priceDate)) return out;
  const leg = (sym) => {
    const a = num(at[sym]), b = num(now[sym]);
    return sym && a && b ? b / a - 1 : null;
  };
  out.sectorSymbol = dec.benchmarks?.secondary || null;
  out.spySince = leg(dec.benchmarks?.primary || "SPY");
  out.sectorSince = leg(out.sectorSymbol);
  out.benchOn = now.date;
  return out;
}

/**
 * Every sealed call, with how it has played out. One row per contract.
 *
 * "vs S&P" and "vs sector" are since the call: the stock's price change minus
 * the fund's over the same closes (price only, dividends not counted). They
 * need `bench` (see benchSince); without it they are null and the page says
 * so. `vsMarket` is the latest graded window's figure, as the record stores it.
 */
export function callRecord(snapshot, quotes = {}, bench = null) {
  const idx = indexSnapshot(snapshot, quotes);
  return Object.values(idx.decisions)
    .filter((dec) => dec.decisionDate)
    .map((dec) => {
      const t = dec.ticker;
      const { price, date } = idx.priceNow(t);
      const then = num(dec.entryPrice);
      const move = price != null && then ? price / then - 1 : null;
      const b = benchSince(bench, dec, date);
      const marks = (idx.marksBy[t] || []).filter((m) => m.status === "scored" || m.state === "scored");
      const last = marks.at(-1) || null;
      const vsMarket = last && num(last.subjectReturn) != null && num(last.marketReturn) != null
        ? last.subjectReturn - last.marketReturn : null;
      const view = latestView(idx, t);
      const now = classifyTicker(idx, t);
      return {
        ticker: t,
        name: idx.name(t),
        date: dec.decisionDate,
        verdict: dec.decision,
        conviction: num(dec.conviction),
        priceThen: then,
        priceNow: price,
        priceDate: date,
        move,
        spySince: b.spySince,
        sectorSince: b.sectorSince,
        sectorSymbol: b.sectorSymbol,
        vsSpySince: move != null && b.spySince != null ? move - b.spySince : null,
        vsSectorSince: move != null && b.sectorSince != null ? move - b.sectorSince : null,
        vsMarket,
        vsMarketWindow: last?.windowDays ?? null,
        marketSymbol: last?.marketSymbol || null,
        marks: marks.map((m) => ({ window: m.windowDays, verdict: m.callVerdict || null,
                                   subject: num(m.subjectReturn), market: num(m.marketReturn) })),
        right: marks.filter((m) => m.callVerdict === "right").length,
        wrong: marks.filter((m) => m.callVerdict === "wrong").length,
        latestVerdict: view?.verdict || null,
        latestDate: view?.date || null,
        changed: !!(view && view.source !== "sealed" && view.verdict !== dec.decision),
        listNow: now.list,
        outsideRange: now.outsideRange,
        rangeNote: now.rangeNote,
      };
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.ticker.localeCompare(b.ticker));
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** The numbers behind "How past calls did". */
export function recordSummary(snapshot, rows) {
  const track = snapshot?.trackRecord?.rows?.[0] || {};
  const by = (v) => rows.filter((r) => r.verdict === v);
  const judged = rows.flatMap((r) => r.marks.filter((m) => m.verdict === "right" || m.verdict === "wrong"));
  const right = judged.filter((m) => m.verdict === "right").length;
  // Against the S&P (not the sector) on the same scored windows: a buy is right
  // if the stock beat SPY, an avoid if it lagged. Computed here, labelled so.
  const vsSpy = rows.flatMap((r) => (r.verdict === "BUY" || r.verdict === "AVOID")
    ? r.marks.filter((m) => m.subject != null && m.market != null).map((m) => ({ v: r.verdict, x: m.subject - m.market }))
    : []);
  const spyRight = vsSpy.filter((m) => (m.v === "BUY" ? m.x > 0 : m.x < 0)).length;
  const moveOf = (v) => mean(by(v).map((r) => r.move).filter((x) => x != null));

  // The chance baseline for exactly this mix of graded checks.
  const judgedBy = (v) => rows.filter((r) => r.verdict === v)
    .reduce((n, r) => n + r.marks.filter((m) => m.verdict === "right" || m.verdict === "wrong").length, 0);
  const jb = judgedBy("BUY"), ja = judgedBy("AVOID");
  const chance = jb + ja ? (jb * P_BEAT_SECTOR + ja * (1 - P_BEAT_SECTOR)) / (jb + ja) : null;

  // Since the call, by sealed verdict (exploratory: not a pre-registered grade).
  const sinceOf = (v) => {
    const xs = by(v).filter((r) => r.move != null && r.vsSpySince != null && r.vsSectorSince != null);
    return {
      calls: by(v).length,
      covered: xs.length,
      move: mean(xs.map((r) => r.move)),
      spy: mean(xs.map((r) => r.spySince)),
      sector: mean(xs.map((r) => r.sectorSince)),
      vsSpy: mean(xs.map((r) => r.vsSpySince)),
      vsSector: mean(xs.map((r) => r.vsSectorSince)),
      beatSector: xs.filter((r) => r.vsSectorSince > 0).length,
      lagSector: xs.filter((r) => r.vsSectorSince < 0).length,
    };
  };
  const covered = rows.filter((r) => r.vsSpySince != null);
  const since = covered.length
    ? { asOf: rows.find((r) => r.vsSpySince != null)?.priceDate || null,
        buy: sinceOf("BUY"), avoid: sinceOf("AVOID"), wait: sinceOf("WAIT"),
        spy: mean(covered.map((r) => r.spySince)) }
    : null;

  return {
    chance,
    chanceMix: { buy: jb, avoid: ja },
    since,
    outsideRangeNow: rows.filter((r) => r.outsideRange).length,
    calls: rows.length,
    started: track.started || rows.map((r) => r.date).sort()[0] || null,
    buy: by("BUY").length, wait: by("WAIT").length, avoid: by("AVOID").length,
    marksScored: track.marks?.scored ?? null,
    marksTotal: track.marks ? (track.marks.scored || 0) + (track.marks.pending || 0) : null,
    judged: judged.length,
    right,
    hitRate: judged.length ? right / judged.length : null,
    vsSpyJudged: vsSpy.length,
    vsSpyRight: spyRight,
    avgMoveBuy: moveOf("BUY"),
    avgMoveAvoid: moveOf("AVOID"),
    avgMoveWait: moveOf("WAIT"),
    nextDue: track.nextDue || null,
    independentDates: new Set((track.resolved || []).map((m) => m.dueDate)).size || null,
  };
}

/**
 * The `bench` callRecord needs: closes at each call date (a static file of
 * historical closes) and the latest closes (the nightly scorecards: SPY is
 * carded as "SPX", the sector funds under their own symbols). Only sector
 * cards on the S&P card's date are used, so every fund is priced on one close.
 */
export function benchFrom(anchors, scorecards) {
  const cards = scorecards?.cards || [];
  const spy = cards.find((c) => c?.asset === "SPX" && /SPY/.test(String(c.label || "")));
  if (!anchors?.at || !spy?.asOf || num(spy.price) == null) return null;
  const now = { date: spy.asOf, SPY: spy.price };
  for (const c of cards) {
    if (/^XL[A-Z]{1,2}$/.test(c?.asset || "") && c.asOf === spy.asOf && num(c.price) != null) now[c.asset] = c.price;
  }
  return { at: anchors.at, now };
}

/** Screen rows -> quotes map, for prices and names the snapshot lacks. */
export function quotesFromScreen(screen) {
  const out = {};
  for (const r of screen?.rows || []) {
    if (r?.ticker) out[r.ticker] = { price: num(r.price), date: r.quoteDate || null, name: r.name || null };
  }
  return out;
}
