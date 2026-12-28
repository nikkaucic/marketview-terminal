// MarketView: everything the Today page needs, assembled once on the server.
//
// lib/simple.js classifies every name (todayBook). When data/fund_brief.json is
// present, the PM desk's calls re-bucket those rows into Buy now / Soon / Close
// / Avoid (lib/desks.js pmLists, Nik decision 1B); without it the engine's
// lists stand. This also joins each row to its daily bars (public/bars/, written by
// scripts/fetch-bars.mjs), the levels in lib/levels.js, and the contract,
// fresh-look and audit details the detail sheet shows. Server-only: it reads
// the bars from disk at build time, so the page ships plain serialisable props.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { bookSnapshot, callHistory, todayBook } from "@/lib/company";
import { bookSummary, deskBrief, macroDesk, pmLists, pmNote, technicalOverride } from "@/lib/desks";
import {
  MIN_RR, baseValue, calledBuy, contextLine, hashGroups, levelsFor, rowNote, shortRule, verdictWord,
} from "@/lib/levels";
import { LISTS } from "@/lib/simple";

const BARS_DIR = path.join(process.cwd(), "public", "bars");
const CONTEXT_FILE = path.join(process.cwd(), "data", "context.json");
// The desk files the engine exports (paper_book, fund_brief, news_macro).
// data/ by default; MARKETVIEW_DESK_DIR
// points a preview build at another checkout's data/ before they land here.
const DESK_DIR = process.env.MARKETVIEW_DESK_DIR
  ? path.resolve(/*turbopackIgnore: true*/ process.env.MARKETVIEW_DESK_DIR)
  : path.join(process.cwd(), "data");
const MAX_CATALYSTS = 3;
const LIST_LABEL = { buy: "Buy now", wait: "Soon", sell: "Close", avoid: "Avoid", unclear: "No clear call" };

// Absent, unreadable or not an object gives null; never throws.
function readDesk(name) {
  const f = path.join(DESK_DIR, name);
  if (!existsSync(f)) return null;
  try {
    const j = JSON.parse(readFileSync(f, "utf8"));
    return j && typeof j === "object" && !Array.isArray(j) ? j : null;
  } catch { return null; }
}

function readBars(t) {
  const f = path.join(BARS_DIR, `${t}.json`);
  if (!existsSync(f)) return null;
  try { return JSON.parse(readFileSync(f, "utf8")).bars || null; } catch { return null; }
}

// Display-only context the engine writes each night (macro line candidates,
// cited catalysts). Absent or unreadable gives null and the page shows none of
// it; it never throws and never reaches lib/simple.js, so it cannot change a
// list. Expiry and the 48h window are decided client-side (lib/macro.js).
function readContext() {
  if (!existsSync(CONTEXT_FILE)) return null;
  try {
    const ctx = JSON.parse(readFileSync(CONTEXT_FILE, "utf8"));
    return ctx && typeof ctx === "object" && ctx.display_only === true ? ctx : null;
  } catch { return null; }
}

const r4 = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : null);
const cleanLevels = (lv) => Object.fromEntries(Object.entries(lv).map(([k, v]) => [k, typeof v === "number" ? r4(v) : v]));

function detail(snapshot, row, bars, ctx, desks = {}) {
  const t = row.ticker;
  const dec = (snapshot.decisions?.rows || []).find((d) => d.ticker === t) || null;
  const audit = (snapshot.dataAudit?.rows || []).find((d) => d.ticker === t) || null;
  const looks = (snapshot.freshLooks?.rows || []).filter((f) => f.ticker === t);
  const base = baseValue(dec);
  const lv = levelsFor(row, bars, base, technicalOverride(desks.paperBook, t));
  const position = desks.book?.positions?.find((p) => p.t === t) || null;
  const called = row.list === "sell" ? calledBuy(dec, looks, row) : null;
  const look = row.viewSource === "fresh" ? looks.find((f) => f.lookedOn === row.viewDate && f.decision) : null;
  const n = bars?.length || 0;
  const chg = n >= 2 ? { abs: bars[n - 1][4] - bars[n - 2][4], pct: bars[n - 1][4] / bars[n - 2][4] - 1 } : null;

  return {
    t, name: row.name, list: row.list,
    price: r4(row.price), priceDate: row.priceDate,
    chg: chg && { abs: r4(chg.abs), pct: r4(chg.pct) },
    hasBars: n > 0,
    lv: cleanLevels(lv),
    note: pmNote(row) || rowNote(row, { called }),
    why: row.why, flag: row.flag || null,
    ctx: contextLine(row, lv),
    outsideRange: row.outsideRange, rangeNote: row.rangeNote,
    view: { verdict: row.viewVerdict, source: row.viewSource, date: row.viewDate, conviction: row.conviction },
    called,
    nowWord: row.pm && row.engineList !== row.list ? row.pm.call.toLowerCase() : verdictWord(row.viewVerdict),
    pm: row.pm || null, engineList: row.engineList || null,
    // What the engine's latest view said, for a row the PM moved onto Close.
    wasWord: row.pm && row.engineList !== row.list ? verdictWord(row.viewVerdict) : null,
    sector: dec?.benchmarks?.sectorLabel || null,
    catalysts: Array.isArray(ctx?.catalysts?.[t]) ? ctx.catalysts[t].slice(0, MAX_CATALYSTS) : [],
    brief: deskBrief(desks.fundBrief, t),
    position,
    look: look ? { date: look.lookedOn, verdict: look.decision, price: r4(look.price), prompted: look.promptedBy || null } : null,
    contract: dec ? {
      id: dec.contractId, verdict: dec.decision, date: dec.decisionDate, entry: r4(dec.entryPrice),
      conviction: dec.conviction, horizonDays: dec.horizonDays,
      sizePct: dec.sizing?.targetPct ?? null, stopBasis: dec.sizing?.stopBasis || null,
      benchmarks: [dec.benchmarks?.primary, dec.benchmarks?.secondary].filter(Boolean),
      hash: hashGroups(dec.contractHash),
      hashFull: dec.contractHash || null,
      verified: /^OK\b/.test(String(dec.integrity || "")),
      integrity: dec.integrity || null,
      rules: (dec.invalidations || []).map((v) => ({
        text: shortRule(v.description), full: v.description || "", threshold: v.threshold || "",
        by: v.checkBy || null, critical: v.materiality === "critical", action: v.actionIfTriggered || null,
      })),
      scenarios: (dec.scenarios || []).map((s) => ({
        name: s.name, p: r4(s.probability), value: r4(s.targetPrice),
        vs: row.price && s.targetPrice ? r4(s.targetPrice / row.price - 1) : null,
      })),
    } : null,
    audit: audit ? {
      present: audit.coverage?.present ?? null, required: audit.coverage?.required ?? null,
      newest: audit.newestEvidence || null, ageDays: audit.newestEvidenceAgeDays ?? null,
      claims: audit.claims?.total ?? null, unsupported: audit.claims?.unsupported ?? null,
      critical: audit.absenceCounts?.critical ?? 0, important: audit.absenceCounts?.important ?? 0,
    } : null,
  };
}

export function marketviewToday() {
  const snapshot = bookSnapshot();
  const book = todayBook();
  const { summary } = callHistory();
  const ctx = readContext();
  const paperBook = readDesk("paper_book.json");
  const fundBrief = readDesk("fund_brief.json");
  const newsMacro = readDesk("news_macro.json");
  const desks = { paperBook, fundBrief, book: bookSummary(paperBook) };
  const decBy = Object.fromEntries((snapshot.decisions?.rows || []).map((d) => [d.ticker, d]));
  const pm = pmLists(book.lists, fundBrief, (t) => baseValue(decBy[t] || null));
  const groups = {};
  const listOf = {};
  for (const k of LISTS) {
    groups[k] = pm.lists[k].map((row) => detail(snapshot, row, readBars(row.ticker), ctx, desks));
    for (const row of pm.lists[k]) listOf[row.ticker] = LIST_LABEL[k];
  }
  return {
    groups,
    counts: pm.counts,
    listSource: pm.source,
    asOf: book.asOf,
    freshness: book.freshness,
    builtAt: snapshot.builtAt || null,
    nightly: snapshot.nightly || null,
    minRR: MIN_RR,
    macro: ctx?.macro_banner || null,
    book: desks.book,
    pmDesk: fundBrief ? { generatedAt: fundBrief.generated_at || null, authority: fundBrief.authority || null, drives: pm.source === "pm", moved: pm.moved } : null,
    desk: macroDesk({ newsMacro, context: ctx, snapshot, listOf, builtAt: snapshot.builtAt }),
    contextNote: ctx?.footnote || null,
    record: summary ? {
      calls: summary.calls, started: summary.started, right: summary.right, judged: summary.judged,
      hitRate: summary.hitRate ?? null, chance: summary.chance ?? null,
    } : null,
  };
}

/**
 * The lists and desk figures without bars, levels or detail, for pages that
 * only name and count (the Guide, More). The same pmLists call as marketviewToday,
 * so a name sits on the same list on every page.
 */
export function deskLists() {
  const snapshot = bookSnapshot();
  const book = todayBook();
  const fundBrief = readDesk("fund_brief.json");
  const decBy = Object.fromEntries((snapshot.decisions?.rows || []).map((d) => [d.ticker, d]));
  const pm = pmLists(book.lists, fundBrief, (t) => baseValue(decBy[t] || null));
  return {
    lists: pm.lists,
    counts: pm.counts,
    source: pm.source,
    pmAt: fundBrief?.generated_at || null,
    covered: fundBrief?.tickers && typeof fundBrief.tickers === "object" ? Object.keys(fundBrief.tickers).length : 0,
    // { held_back, changed, new, confirmed, guard_forced } from the PM desk's stability rule, or null.
    stability: fundBrief?.pm?.stability && typeof fundBrief.pm.stability === "object" ? fundBrief.pm.stability : null,
    book: bookSummary(readDesk("paper_book.json")),
    macroTrack: macroDesk({ newsMacro: readDesk("news_macro.json") }).track,
  };
}
