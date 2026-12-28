// MarketView: the price levels a row shows, and the few words that explain it.
//
// Pure functions of a lib/simple.js row plus that name's daily bars, so the
// node test can check them against the real export. Nothing here changes which
// list a name is on: lib/simple.js decides that, and this file only adds the
// levels and the plain-English sentences around it.
//
// ## Where each level comes from
//
//   Target     The base-case value from the sealed contract (row.keyPrice when
//              the row's key is the base-case value). Not used, as a target,
//              when the row is outside the model's range: that value is a
//              rough guess (lib/simple.js, RANGE_*), so it is shown faint and
//              no reward-to-risk is computed from it.
//   Stop       A real downside stop, ALWAYS strictly under today's price
//              (technicals() below, method "swing_atr"): the nearest confirmed
//              swing low at least one ATR(14) under the price, less half an
//              ATR of buffer; with no such swing low in the last quarter, the
//              price less 2.5 ATR. When data/paper_book.json carries a stop for
//              the name (technical_levels[t].stop) that is below the price, it
//              is used instead. Still a REVIEW level, not a sell order: the
//              engine exits on thesis breaks. The 200-day average is NOT a
//              stop: it is reported separately as the trend regime ("Below
//              200d avg ($24.27)"), because a long under its 200-day average
//              would otherwise get a "stop" above the price (T, BMY, Dec 2026).
//   Buy up to  The highest price that still gives MIN_RR to 1 reward to risk
//              between the stop and the target:
//                (target - P) / (P - stop) = MIN_RR  =>  P = (target + MIN_RR*stop) / (1 + MIN_RR)
//              With no target on record, the price the buy was made at (the
//              row's "price when called") is the most it should cost.
//   R:R        (target - price) / (price - stop), at today's price.
//   Trigger    The contract's buy-below price, for Soon (wait) rows, and the
//              "worth a look below" price for avoids.

export const MIN_RR = 3;
export const MA_DAYS = 200;
export const STOP_DAYS = MA_DAYS; // kept for callers that check bar history length
export const ATR_DAYS = 14;
export const SWING_K = 3;          // a swing low is the lowest low of the 3 bars either side
export const SWING_LOOKBACK = 63;  // about a quarter of trading days
export const STOP_BUFFER_ATR = 0.5;
export const MIN_STOP_ATR = 1;     // a stop closer than one ATR is noise, not structure
export const FALLBACK_ATR = 2.5;
export const STOP_METHOD = "swing_atr";

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MINUS = "−";

/** "2026-10-27" -> "Oct 27". */
export function shortDate(iso) {
  if (!iso || typeof iso !== "string") return "";
  const [, m, d] = iso.slice(0, 10).split("-").map(Number);
  return m && d ? `${MONTHS[m - 1]} ${d}` : iso;
}

/** 1234.5 -> "1,234.50". */
export function px(v) {
  const n = num(v);
  return n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Signed percent with a real minus sign: 0.358 -> "+35.8%", -0.093 -> "−9.3%". */
export function pct(frac, digits = 1) {
  const n = num(frac);
  if (n == null) return "—";
  const s = Math.abs(n * 100).toFixed(digits);
  if (Number(s) === 0) return `${(0).toFixed(digits)}%`;
  return `${n > 0 ? "+" : MINUS}${s}%`;
}

/** Unsigned percent: 0.041 -> "4.1%". */
export const absPct = (frac, digits = 1) => (num(frac) == null ? "—" : `${Math.abs(frac * 100).toFixed(digits)}%`);

/** Mean of the last `n` closes; null without enough history. Bars are [date, o, h, l, c]. */
export function sma(bars, n = MA_DAYS) {
  if (!Array.isArray(bars) || bars.length < n) return null;
  let sum = 0;
  for (let i = bars.length - n; i < bars.length; i++) sum += bars[i][4];
  return sum / n;
}

/** Mean true range of the last `n` bars; null without n+1 bars. */
export function atr(bars, n = ATR_DAYS) {
  if (!Array.isArray(bars) || bars.length < n + 1) return null;
  let sum = 0;
  for (let i = bars.length - n; i < bars.length; i++) {
    const [, , h, l] = bars[i];
    const pc = bars[i - 1][4];
    sum += Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
  }
  return sum / n;
}

/** Confirmed swing points in the last `lookback` bars: {i, price}, newest first. */
export function swings(bars, kind = "low", k = SWING_K, lookback = SWING_LOOKBACK) {
  if (!Array.isArray(bars)) return [];
  const col = kind === "low" ? 3 : 2;
  const better = kind === "low" ? (a, b) => a <= b : (a, b) => a >= b;
  const out = [];
  const n = bars.length;
  for (let i = n - 1 - k; i >= Math.max(k, n - lookback); i--) {
    const v = bars[i][col];
    let ok = true;
    for (let j = i - k; j <= i + k && ok; j++) if (j !== i && !better(v, bars[j][col])) ok = false;
    if (ok) out.push({ i, price: v });
  }
  return out;
}

/** "Below 200d avg ($24.27)" / "Above 200d avg ($24.27)", or null. */
export function trendLabel(t) {
  if (!t || num(t.ma200) == null || !t.regime) return null;
  return `${t.regime === "below_200d" ? "Below" : "Above"} 200d avg ($${px(t.ma200)})`;
}

/**
 * The technical structure of one name from its daily bars, at today's price.
 * `override` is data/paper_book.json's technical_levels[t], if any: its stop
 * wins when it is a number strictly under the price. Whatever the inputs,
 * the returned stop is null or strictly < price -- never above it.
 */
export function technicals(bars, price, override = null) {
  const p = num(price);
  const out = {
    stop: null, stopMethod: null, atr14: null, ma50: null, ma200: null, regime: null,
    support: null, resistance: null, low52: null, high52: null, structureNote: null,
  };
  if (p == null || p <= 0) return out;
  const ok = Array.isArray(bars) && bars.length > 0;
  out.atr14 = num(override?.atr14) ?? (ok ? atr(bars) : null);
  out.ma50 = num(override?.ma50) ?? (ok ? sma(bars, 50) : null);
  out.ma200 = num(override?.ma200) ?? (ok ? sma(bars, MA_DAYS) : null);
  if (out.ma200 != null) out.regime = p >= out.ma200 ? "above_200d" : "below_200d";
  if (ok) {
    const yr = bars.slice(-252);
    out.low52 = Math.min(...yr.map((b) => b[3]));
    out.high52 = Math.max(...yr.map((b) => b[2]));
    const hi = swings(bars, "high", SWING_K, 126).filter((s) => s.price > p).sort((a, b) => a.price - b.price)[0];
    out.resistance = hi ? hi.price : (out.high52 > p ? out.high52 : null);
  }
  const ov = num(override?.stop);
  if (ov != null && ov < p && ov > 0) {
    out.stop = ov;
    out.stopMethod = override.stop_method || "paper_book";
    out.support = num(override.support) ?? null;
    if (num(override.resistance) != null && override.resistance > p) out.resistance = override.resistance;
  } else if (ok && out.atr14 != null && out.atr14 > 0) {
    const a = out.atr14;
    const floor = p - MIN_STOP_ATR * a;
    const low = swings(bars, "low")
      .filter((s) => s.price - STOP_BUFFER_ATR * a <= floor)
      .sort((x, y) => y.price - x.price)[0];
    if (low) {
      out.stop = low.price - STOP_BUFFER_ATR * a;
      out.stopMethod = STOP_METHOD;
      out.support = low.price;
    } else {
      out.stop = p - FALLBACK_ATR * a;
      out.stopMethod = "atr";
    }
  }
  if (!(out.stop != null && out.stop < p && out.stop > 0)) { out.stop = null; out.stopMethod = null; }
  if (out.stop != null) {
    const how = out.stopMethod === STOP_METHOD ? `swing low ${px(out.support)} less ½ ATR`
      : out.stopMethod === "atr" ? `${FALLBACK_ATR} ATR under price` : "paper book";
    const tl = trendLabel(out);
    out.structureNote = `${tl ? `${tl}; ` : ""}stop ${px(out.stop)} (${how}, ${MINUS}${absPct((p - out.stop) / p)}).`;
  }
  return out;
}

/** The base-case value on a sealed contract, or null. */
export function baseValue(decision) {
  const s = (decision?.scenarios || []).find((x) => x?.name === "base");
  return num(s?.targetPrice);
}

/**
 * The levels for one row.
 *   row       a lib/simple.js row
 *   bars      that name's daily bars ([date, o, h, l, c], oldest first), or null
 *   base      the base-case value from the sealed contract, if any
 *   override  data/paper_book.json technical_levels[t], if any (its stop wins when under the price)
 */
export function levelsFor(row, bars, base = null, override = null) {
  const price = num(row?.price);
  const key = num(row?.keyPrice);
  const t = technicals(bars, price, override);
  const out = {
    price, stop: null, stopMethod: null, buyUpTo: null, buyUpToBasis: null, target: null, targetRough: null,
    rr: null, upside: null, trigger: null, away: null, base: num(base), vsBase: null,
    techStop: t.stop, techStopMethod: t.stopMethod, atr14: t.atr14, ma50: t.ma50, ma200: t.ma200, regime: t.regime,
    support: t.support, resistance: t.resistance, low52: t.low52, high52: t.high52, structureNote: t.structureNote,
  };
  if (price == null) return out;
  if (out.base != null) out.vsBase = (out.base - price) / price;

  if (row.list === "buy") {
    const isBase = row.keyLabel === "base-case value" && key != null;
    if (isBase && !row.outsideRange) out.target = key;
    if (isBase && row.outsideRange) out.targetRough = key;
    out.stop = t.stop;
    out.stopMethod = t.stopMethod;
    if (out.target != null) {
      out.upside = (out.target - price) / price;
      if (out.stop != null && out.target > out.stop) {
        out.buyUpTo = (out.target + MIN_RR * out.stop) / (1 + MIN_RR);
        out.buyUpToBasis = "rr";
        if (price > out.stop) out.rr = (out.target - price) / (price - out.stop);
      }
    } else if (row.keyLabel === "price when called" && key != null) {
      out.buyUpTo = key;
      out.buyUpToBasis = "called";
    }
    if (out.targetRough != null) out.upside = (out.targetRough - price) / price;
    return out;
  }
  if (row.list === "wait" || (row.list === "avoid" && row.keyLabel === "worth a look below")) {
    out.trigger = key;
    if (key != null) out.away = (key - price) / price;
    return out;
  }
  if (row.keyLabel === "base-case value" && key != null && out.base == null) {
    out.base = key;
    out.vsBase = (key - price) / price;
  }
  return out;
}

const CAP = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const VERDICT = { BUY: "buy", WAIT: "wait", AVOID: "avoid", NO_ACTION: "no action", REFUSED: "no verdict" };
export const verdictWord = (v) => VERDICT[v] || (v ? String(v).toLowerCase().replace(/_/g, " ") : "—");

/**
 * When the book last said buy on a name the latest view has turned against:
 * the sealed BUY if there is one, else the first fresh look that said buy
 * (the same rule lib/simple.js uses to put the name on the sell list).
 */
export function calledBuy(decision, looks, row) {
  if (decision?.decision === "BUY") return { date: decision.decisionDate, source: "sealed" };
  const first = (looks || [])
    .filter((f) => f.decision === "BUY" && !(row?.viewSource === "fresh" && f.lookedOn === row.viewDate))
    .sort((a, b) => String(a.lookedOn).localeCompare(String(b.lookedOn)))[0];
  return first ? { date: first.lookedOn, source: "fresh" } : null;
}

/** The one muted note a row carries: the reason in a few words. */
export function rowNote(row, { called } = {}) {
  const fresh = row.viewSource === "fresh";
  const vd = shortDate(row.viewDate);
  if (row.list === "buy") {
    if (row.outsideRange) return "Outside model range: rough value";
    if (row.keyLabel === "price when called") return "No sealed contract yet";
    if (fresh && row.sealedVerdict && row.sealedVerdict !== "BUY") return `Fresh look ${vd}: ${verdictWord(row.sealedVerdict)} → buy`;
    return fresh ? `Fresh look ${vd} said buy` : `Sealed buy, ${vd}`;
  }
  if (row.list === "wait") {
    if (row.flag) return "At its buy-below price: fresh look due";
    return fresh ? `Wait confirmed ${vd}` : `Sealed wait, ${vd}`;
  }
  if (row.list === "sell") {
    const from = called?.date ? (called.source === "sealed" ? "Sealed buy" : `Buy ${shortDate(called.date)}`) : "Was a buy";
    if (row.viewVerdict === "BUY") return "Price passed the base-case value";
    return `${from} → ${verdictWord(row.viewVerdict)} ${vd}`;
  }
  if (row.list === "avoid") {
    if (/too uncertain/.test(row.why)) return `Too uncertain (conviction ${row.conviction ?? "—"})`;
    if (/Costs more/.test(row.why)) return "Costs more than its value";
    return fresh ? `Fresh look ${vd} said avoid` : "Risk-weighted case says avoid";
  }
  if (/too uncertain/.test(row.why)) return `Too uncertain to act on (conviction ${row.conviction ?? "—"})`;
  if (/no sensible buy-below/.test(row.why)) return "Wait, no buy-below price";
  if (/no action/.test(row.why)) return `${fresh ? `Fresh look ${vd}` : "Sealed"}: no action`;
  if (/could not value|declined|no verdict/.test(row.why)) return "Could not be valued";
  return row.viewVerdict ? CAP(verdictWord(row.viewVerdict)) : "Not judged yet";
}

/**
 * The plain-English line under a chart, as segments: [text, emphasis?].
 * Emphasis marks the one or two figures the eye should land on.
 */
export function contextLine(row, lv) {
  const p = lv.price;
  if (p == null) return [[row.why || "No current price."]];
  if (row.list === "buy") {
    if (lv.buyUpTo != null && lv.buyUpToBasis === "rr") {
      const d = (lv.buyUpTo - p) / p;
      const head = d >= 0
        ? [["Price is "], [`${absPct(d)} under`, true], [" Buy up to. "]]
        : [["Price is "], [`${absPct(d)} over`, true], [` Buy up to, so reward to risk is under ${MIN_RR} to 1 here. `]];
      const tail = lv.rr != null
        ? [[`Target is ${absPct(lv.upside)} above and the stop ${absPct((p - lv.stop) / p)} below, so `], [`${lv.rr.toFixed(1)} to 1`, true], [" reward to risk at today’s price."]]
        : [["No stop under the price could be set from the bars: review before acting."]];
      return [...head, ...tail, ...regimeTail(lv)];
    }
    if (lv.buyUpToBasis === "called") {
      const stop = lv.stop != null ? ` Stop ${px(lv.stop)}, ${absPct((p - lv.stop) / p)} below.` : "";
      return [["No base-case value on record. Price is "], [`${absPct((lv.buyUpTo - p) / lv.buyUpTo)} under`, true], [` the ${px(lv.buyUpTo)} it was called a buy at.${stop}`], ...regimeTail(lv)];
    }
    if (lv.targetRough != null) {
      const stop = lv.stop != null ? ` The stop is ${px(lv.stop)}, ${absPct((p - lv.stop) / p)} below.` : "";
      return [["The base-case value is "], [`${(lv.targetRough / p).toFixed(1)}× the price`, true], [`, outside the model’s range, so no reward to risk is worked out from it.${stop}`], ...regimeTail(lv)];
    }
    return [[row.why]];
  }
  if (row.list === "wait" && lv.trigger != null) {
    return lv.away < 0
      ? [["Needs a "], [`${absPct(lv.away)} fall`, true], [` to reach the ${px(lv.trigger)} trigger. `], [row.viewSource === "fresh" ? `A fresh look on ${shortDate(row.viewDate)} confirmed the wait.` : `The sealed wait from ${shortDate(row.viewDate)} still stands.`]]
      : [["Price is "], ["at or under the trigger", true], [` (${px(lv.trigger)}). A fresh look is due before acting.`]];
  }
  if (row.list === "sell" && lv.base != null) {
    return [[`${row.why} `], ["Base value "], [`${pct(lv.vsBase)}`, true], [" from here."]];
  }
  return [[row.why]];
}

/** " Below 200d avg (24.27): ..." when the price is under its 200-day average. */
function regimeTail(lv) {
  if (lv.regime !== "below_200d" || lv.ma200 == null) return [];
  return [[" "], [`Below 200d avg (${px(lv.ma200)})`, true], [": the price is in a downtrend the buy case does not see."]];
}

/** Shorten an invalidation condition to its first clause for the sheet's list. */
export function shortRule(description, max = 78) {
  const s = String(description || "").trim();
  if (s.length <= max) return s;
  const cut = s.split(/,\s|;\s|\s—\s|\s--\s/)[0];
  if (cut.length <= max) return cut;
  return `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

/** A sha256 hex string in 8-character groups. */
export function hashGroups(hash) {
  return String(hash || "").match(/.{1,8}/g) || [];
}
