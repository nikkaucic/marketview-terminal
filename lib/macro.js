// MarketView: the quiet macro line and the detail-sheet catalysts. Pure, no I/O.
//
// Both read data/context.json, which the engine writes each night
// (investing-terminal apps/cli/context.py). Display only: nothing here can
// change a list, a level or a call -- lib/simple.js decides those and never
// sees this file.
//
// The macro line is decided here, against the reader's own clock, not at
// build time. The page is rebuilt once a night, so the engine exports a week
// of candidates and this picks: at most ONE line, only while a USD
// high-impact event is <= 48h away, until an hour after it. Otherwise null,
// and the page renders nothing at all. A stale calendar also gives null: it
// cannot vouch for a quiet day, and it must not shout either.

export const HORIZON_MS = 48 * 3_600_000;
export const AFTER_MS = 60 * 60_000;
export const TZ = "America/New_York"; // US releases are scheduled on the New York clock (ET, DST-aware).
export const MAX_CATALYSTS = 3;
export const NOTE = "Elevated volatility window";
export const PRIORITY = ["fomc_decision", "cpi", "nfp", "core_pce", "fomc_presser", "fed_chair", "gdp", "ppi", "retail"];

const rank = (kind) => {
  const i = PRIORITY.indexOf(kind);
  return i < 0 ? PRIORITY.length : i;
};
// Explicit time zone, so the server HTML and every reader's browser agree.
const fmtTime = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
const fmtDate = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
const fmtWd = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" });
const fmtYmd = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
/** Days since epoch on the New York calendar. */
const etDay = (ms) => Math.floor(Date.parse(`${fmtYmd.format(ms)}T00:00:00Z`) / 86_400_000);

/** "8:30 AM" on the New York clock. */
export function etTime(ms) {
  return fmtTime.format(ms).replace(/\u202f/g, " ");
}

/** "Fri, Jan 8" on the New York calendar. */
export function etDate(ms) {
  return fmtDate.format(ms);
}

/** "today" / "tomorrow" / "Wed", relative to `nowMs`, on the New York calendar. */
export function etWhen(atMs, nowMs) {
  const diff = etDay(atMs) - etDay(nowMs);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  return fmtWd.format(atMs);
}

/**
 * The one candidate in the window, with its line; null on a quiet or stale day.
 * Earliest wins; a tie goes to the priority order.
 */
export function macroLine(macroBanner, nowMs) {
  const mb = macroBanner;
  if (!mb || mb.v !== 1 || mb.stale !== false || !Array.isArray(mb.candidates)) return null;
  if (typeof nowMs !== "number" || !Number.isFinite(nowMs)) return null;
  const live = [];
  for (const c of mb.candidates) {
    const at = Date.parse(c?.at);
    if (!c?.label || Number.isNaN(at)) continue;
    if (at - nowMs <= HORIZON_MS && nowMs <= at + AFTER_MS) live.push({ c, at });
  }
  if (!live.length) return null;
  live.sort((a, b) => a.at - b.at || rank(a.c.kind) - rank(b.c.kind));
  const { c, at } = live[0];
  const what = `${c.label}${Array.isArray(c.with) && c.with[0] ? ` + ${c.with[0]}` : ""}`;
  const when = at <= nowMs ? `released ${etTime(at)}` : `${etWhen(at, nowMs)} ${etTime(at)}`;
  return {
    text: `${what} ${when} ET · ${c.note || NOTE}`,
    at: c.at,
    kind: c.kind,
    detail: c.detail && typeof c.detail === "object" ? c.detail : null,
  };
}

/**
 * The next scheduled macro event still ahead of `nowMs`, for the hero card.
 * Sources, in order: a pending desk prediction (it carries the fund's call),
 * the engine's 7-day banner candidates, then the engine's `next_event` (the
 * first release past that window). Anything already released is skipped, so
 * a quiet week never shows last week's event. Null when nothing is scheduled
 * or the calendar is stale: the card then shows a neutral state.
 */
export function nextMacroEvent(predictions, macroBanner, nowMs) {
  if (typeof nowMs !== "number" || !Number.isFinite(nowMs)) return null;
  const ahead = (iso) => {
    const t = Date.parse(iso);
    return !Number.isNaN(t) && t > nowMs ? t : null;
  };
  const preds = (Array.isArray(predictions) ? predictions : [])
    .filter((p) => p && p.event && (!p.status || p.status === "pending") && ahead(p.at) != null)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const mb = macroBanner && macroBanner.stale === false ? macroBanner : null;
  const cal = [...(Array.isArray(mb?.candidates) ? mb.candidates : []), ...(mb?.next_event ? [mb.next_event] : [])]
    .filter((c) => c && c.label && ahead(c.at) != null)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || rank(a.kind) - rank(b.kind));
  const p = preds[0];
  const c = cal[0];
  if (p && (!c || Date.parse(p.at) <= Date.parse(c.at))) {
    return { event: p.event, at: p.at, consensus: p.consensus || null, fund: p.fund || null };
  }
  if (c) {
    const also = Array.isArray(c.with) ? c.with.filter(Boolean) : [];
    return { event: [c.label, ...also].join(" + "), at: c.at, consensus: c.detail?.forecast || null, fund: null };
  }
  return null;
}

/** The line alone, or null. */
export function pickMacroLine(macroBanner, nowMs) {
  return macroLine(macroBanner, nowMs)?.text ?? null;
}

const httpUrl = (u) => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : null);

/**
 * At most three cited, unexpired catalysts for one ticker. `expires` is an
 * inclusive ISO date (hidden after 23:59:59 UTC that day), so a missed night
 * cannot leave a stale bullet. A bullet without a source is never shown.
 */
export function catalystsFor(context, ticker, nowMs) {
  const list = context?.catalysts?.[ticker];
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const c of list) {
    if (!c || typeof c.text !== "string" || !c.text.trim() || !c.source) continue;
    const end = Date.parse(`${String(c.expires || "").slice(0, 10)}T23:59:59Z`);
    if (Number.isNaN(end) || nowMs > end) continue;
    out.push({ kind: c.kind || "news", text: c.text.trim(), source: String(c.source), url: httpUrl(c.url), date: c.date || null });
    if (out.length >= MAX_CATALYSTS) break;
  }
  return out;
}
