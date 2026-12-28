// The front page's lists, checked against the real snapshot -- and against
// small hand-built exports for cases the real one may no longer show. The
// snapshot is refreshed nightly, so real-data tests check that the rules hold
// for whatever it says, not one night's facts.
//
// Run with:  node --test lib/*.test.mjs   (or node lib/simple.test.mjs)
//
// The case this exists for: PEP and PG were sealed BUY on 2026-09-06, and the
// old "Buy today" tile kept listing them after later fresh looks said
// NO_ACTION (PEP, 2026-10-09) and AVOID (PG, 2026-10-24) -- and after PG ran
// past its base-case target. The lists must follow the latest view.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  classifyBook, classifyOne, callRecord, recordSummary, latestView, indexSnapshot,
  quotesFromScreen, LISTS, modelRange, stableLabel, benchFrom, HOLD_NIGHTS,
} from "./simple.js";

const snapshot = JSON.parse(readFileSync(new URL("../data/snapshot.json", import.meta.url), "utf8"));
const screen = JSON.parse(readFileSync(new URL("../public/screen.json", import.meta.url), "utf8"));
const quotes = quotesFromScreen(screen);
const scorecards = JSON.parse(readFileSync(new URL("../data/scorecards.json", import.meta.url), "utf8"));
const anchors = JSON.parse(readFileSync(new URL("../data/call-benchmarks.json", import.meta.url), "utf8"));
const bench = benchFrom(anchors, scorecards);
const book = classifyBook(snapshot, quotes);
const where = (t) => LISTS.find((k) => book.lists[k].some((r) => r.ticker === t));
const row = (t) => book.lists[where(t)].find((r) => r.ticker === t);
const allRows = LISTS.flatMap((k) => book.lists[k]);

// Worked out here straight from the raw export rows, independently of
// simple.js, so the real-data tests check the rules rather than one night's
// facts (the nightly refresh changes prices and adds fresh looks).
const sealedOf = (t) => (snapshot.decisions?.rows || []).find((r) => r.ticker === t) || null;
const baseOf = (d) => (d?.scenarios || []).find((x) => x.name === "base")?.targetPrice ?? null;
function expectedView(t) {
  // Newest of the sealed call and the newest fresh look that returned a verdict.
  const d = sealedOf(t);
  const look = (snapshot.freshLooks?.rows || []).filter((f) => f.ticker === t && f.decision)
    .sort((a, b) => String(a.lookedOn).localeCompare(String(b.lookedOn))).at(-1);
  if (look && (!d || String(look.lookedOn) >= String(d.decisionDate))) return { verdict: look.decision, date: look.lookedOn };
  return d ? { verdict: d.decision, date: d.decisionDate } : null;
}

// A minimal export reproducing PEP's history: sealed BUY on 6 Sep (base-case
// value 165.04), a fresh look on 9 Oct that said NO_ACTION, and -- in later
// nights -- a fresh look on 18 Dec that said BUY again.
const PEP_SEALED = { ticker: "PEP", decision: "BUY", decisionDate: "2026-09-06", entryPrice: 137.63,
  scenarios: [{ name: "bear", targetPrice: 66.67 }, { name: "base", targetPrice: 165.04 }, { name: "bull", targetPrice: 217.36 }] };
const pepLook = (lookedOn, decision, price) => ({ ticker: "PEP", lookedOn, decision, conviction: decision ? 40 : null, price, refused: decision ? null : "BadRequestError: credit balance is too low" });
const pepExport = (looks, price) => ({ asOf: "2026-12-18", decisions: { rows: [PEP_SEALED] },
  freshLooks: { rows: looks }, moves: { rows: [{ ticker: "PEP", price, pricedOn: "2026-12-17" }] } });

test("PEP is not a buy once a fresh look says NO_ACTION, though sealed BUY (the 2026-10-09 case)", () => {
  const book = classifyBook(pepExport([pepLook("2026-10-09", "NO_ACTION", 123.73)], 123.73));
  assert.equal(book.lists.buy.length, 0);
  const r = book.lists.sell[0];
  assert.equal(r.ticker, "PEP");
  assert.equal(r.viewVerdict, "NO_ACTION");
  assert.equal(r.viewDate, "2026-10-09");
  assert.equal(r.sealedVerdict, "BUY");
  assert.match(r.why, /Sealed as a buy on Sep 6, but a fresh look on Oct 9 said take no action/);
});

test("PEP is a buy again when a later fresh look says BUY and the price is under the base-case value", () => {
  const looks = [pepLook("2026-10-09", "NO_ACTION", 123.73), pepLook("2026-12-18", "BUY", 136.47)];
  const r = classifyBook(pepExport(looks, 136.47)).lists.buy[0];
  assert.equal(r?.ticker, "PEP");
  assert.equal(r.viewDate, "2026-12-18");
  assert.equal(r.keyPrice, 165.04);
  // A failed look after it is not a view: still the 18 Dec BUY.
  const failed = classifyBook(pepExport([...looks, pepLook("2026-12-19", null, null)], 136.47));
  assert.equal(failed.lists.buy[0]?.viewDate, "2026-12-18");
  // At or past the base-case value the upside is used up: sell, not buy.
  const past = classifyBook(pepExport(looks, 165.04));
  assert.equal(past.lists.sell[0]?.ticker, "PEP");
  assert.match(past.lists.sell[0].why, /passed the base-case value/);
});

test("PEP on the real export: listed by its latest view, by the rules", () => {
  const exp = expectedView("PEP");
  const v = latestView(indexSnapshot(snapshot, quotes), "PEP");
  assert.equal(v.verdict, exp.verdict);
  assert.equal(v.date, exp.date);
  const r = row("PEP");
  assert.equal(r.viewDate, exp.date);
  const base = baseOf(sealedOf("PEP"));
  // Sealed BUY, so: BUY view under the base-case value -> buy; anything else -> sell.
  const want = exp.verdict === "BUY" && r.price < base ? "buy" : "sell";
  assert.equal(r.list, want, `PEP: view ${exp.verdict} ${exp.date}, price ${r.price}, base ${base}`);
});

test("PG is not a buy: a fresh look on 2026-10-24 said AVOID and price is past its target", () => {
  const v = latestView(indexSnapshot(snapshot, quotes), "PG");
  assert.equal(v.verdict, "AVOID");
  assert.equal(v.date, "2026-10-24");
  const r = row("PG");
  assert.equal(r.list, "sell");
  assert.ok(r.price > r.keyPrice, `PG ${r.price} should be above its base-case target ${r.keyPrice}`);
  assert.ok(Math.abs(r.keyPrice - 162.32) < 0.01);
  assert.match(r.why, /above the base-case value/);
});

test("nothing sealed BUY lands on the buy list just because it was sealed BUY", () => {
  for (const r of book.lists.buy) {
    assert.equal(r.viewVerdict, "BUY", `${r.ticker} is on buy without a BUY view`);
    assert.deepEqual([r.viewVerdict, r.viewDate], Object.values(expectedView(r.ticker)), `${r.ticker} view`);
  }
  // Every sealed BUY whose latest view says something else is on the sell list.
  const turned = (snapshot.decisions?.rows || []).filter((d) => d.decision === "BUY" && expectedView(d.ticker).verdict !== "BUY");
  for (const d of turned) assert.equal(where(d.ticker), "sell", `${d.ticker}: sealed BUY, latest view ${expectedView(d.ticker).verdict}`);
});

test("a later fresh look that failed does not replace a real view", () => {
  // PG's newest looks (2026-12-04/05) failed; its view is still the 10-24 AVOID.
  assert.equal(classifyOne(snapshot, quotes, "PG").viewDate, "2026-10-24");
});

test("every buy is below its base-case value (or below where the buy was made)", () => {
  for (const r of book.lists.buy) assert.ok(r.price < r.keyPrice, `${r.ticker}`);
});

test("every wait row carries a price to wait for", () => {
  for (const r of book.lists.wait) assert.ok(r.keyPrice > 0 && r.keyLabel === "buy below", r.ticker);
});

test("every row says when its view is from (or why it has none)", () => {
  for (const k of LISTS) for (const r of book.lists[k]) {
    assert.ok(r.why, `${r.ticker} has no why`);
    if (k !== "unclear") assert.match(String(r.viewDate), /^\d{4}-\d{2}-\d{2}$/, `${r.ticker}`);
  }
});

test("freshness reports a fresh-look outage (the one from 2026-11-03 to 2026-12-16)", () => {
  const credit = "BadRequestError: Error code: 400 - Your credit balance is too low to access the Anthropic API.";
  const looks = [
    { ticker: "A", lookedOn: "2026-11-03", decision: "AVOID" },
    { ticker: "A", lookedOn: "2026-11-20", decision: null, refused: credit },
    { ticker: "B", lookedOn: "2026-12-16", decision: null, refused: credit },
    { ticker: "B", lookedOn: "2026-12-16", decision: null, refused: "FredError: timeout" },
  ];
  const f = classifyBook({ asOf: "2026-12-16", freshLooks: { rows: looks } }).freshness;
  assert.equal(f.newestFreshLook, "2026-11-03");
  assert.equal(f.newestAttempt, "2026-12-16");
  assert.equal(f.failedSince, 3);
  assert.equal(f.failureReason, "the AI service account ran out of credit");
  assert.equal(f.freshLookAgeDays, 43);
  assert.equal(f.stale, true);
  // Looks working again: not stale, nothing failed since.
  const back = classifyBook({ asOf: "2026-12-18", freshLooks: { rows: [...looks, { ticker: "A", lookedOn: "2026-12-18", decision: "BUY" }] } }).freshness;
  assert.equal(back.newestFreshLook, "2026-12-18");
  assert.equal(back.failedSince, 0);
  assert.equal(back.stale, false);
});

test("freshness on the real export matches its fresh looks", () => {
  const rows = snapshot.freshLooks?.rows || [];
  const newestOk = rows.filter((f) => f.decision).map((f) => f.lookedOn).sort().at(-1) || null;
  const f = book.freshness;
  assert.equal(f.newestFreshLook, newestOk);
  assert.equal(f.newestAttempt, rows.map((x) => x.lookedOn).sort().at(-1) || null);
  assert.equal(f.failedSince, rows.filter((x) => !x.decision && (!newestOk || x.lookedOn > newestOk)).length);
  assert.equal(f.stale, f.freshLookAgeDays == null || f.freshLookAgeDays > 14);
});

test("the record has every sealed contract, verdicts as sealed", () => {
  const rows = callRecord(snapshot, quotes);
  assert.equal(rows.length, snapshot.decisions.rows.length);
  assert.equal(rows.find((r) => r.ticker === "PG").verdict, "BUY");
  const s = recordSummary(snapshot, rows);
  assert.equal(s.calls, rows.length);
  assert.ok(s.judged >= s.right);
});

test("degrades without crashing on an empty or partial snapshot", () => {
  const empty = classifyBook({}, {});
  assert.equal(empty.counts.buy, 0);
  assert.deepEqual(callRecord({}), []);
  const partial = classifyBook({ decisions: { rows: [{ ticker: "X", decision: "BUY", decisionDate: "2026-01-01" }] } });
  assert.equal(partial.lists.unclear[0].ticker, "X"); // no price, no target: cannot confirm
});

/* ------------------------------------------------ outside the model's range -- */

test("modelRange: base over 2x or under 0.5x the price is outside; 2x itself is not", () => {
  assert.equal(modelRange({ base: 200 }, 100).outside, false);
  assert.equal(modelRange({ base: 201 }, 100).outside, true);
  assert.equal(modelRange({ base: 50 }, 100).outside, false);
  assert.equal(modelRange({ base: 49 }, 100).outside, true);
  assert.equal(modelRange({ base: 120 }, 100).outside, false);
  assert.equal(modelRange({}, 100), null);
  assert.equal(modelRange({ base: 120 }, null), null);
});

test("modelRange: a target on the engine's 4x cap or quarter floor is outside", () => {
  // Bounds are multiples of the price the targets were built from (boundRef).
  const capped = modelRange({ bear: 80, base: 150, bull: 400 }, 120, 100);
  assert.equal(capped.outside, true);
  assert.deepEqual(capped.onBound, ["bull"]);
  assert.match(capped.note, /4x cap/);
  const floored = modelRange({ bear: 25, base: 110, bull: 150 }, 100, 100);
  assert.deepEqual(floored.onBound, ["bear"]);
  assert.match(floored.note, /floor/);
  assert.equal(modelRange({ bear: 30, base: 110, bull: 390 }, 100, 100).outside, false);
});

test("BMY is flagged: base far above the price, base and bull on the 4x cap", () => {
  // The ratio moves with the price every night (5.0x on 17 Dec, 4.9x on 20
  // Dec), so check the note states tonight's ratio, not a fixed one.
  const r = row("BMY");
  assert.equal(r.outsideRange, true);
  assert.ok(r.rangeRatio > 2, `ratio ${r.rangeRatio}`);
  const shown = r.rangeRatio >= 10 ? r.rangeRatio.toFixed(0) : r.rangeRatio.toFixed(1);
  assert.match(r.rangeNote, new RegExp(`${shown.replace(".", "\\.")} times today's price`));
  assert.match(r.rangeNote, /base and bull cases sit on the model's 4x cap/);
});

test("today's flagged names are exactly the ones the rule picks", () => {
  // The rule, applied here by hand to every sealed name with a price: base-case
  // value over 2x or under 0.5x the price, or any target within 0.5% of 4x /
  // a quarter of the price the targets were built from (the entry price).
  const want = [];
  for (const d of snapshot.decisions?.rows || []) {
    const r = allRows.find((x) => x.ticker === d.ticker);
    if (r?.viewSource === "nightly") continue; // nightly targets: not in this export yet
    const base = baseOf(d);
    if (!(r?.price > 0) || base == null) continue;
    const ref = d.entryPrice ?? r.price;
    const onBound = (d.scenarios || []).some((x) => x.targetPrice != null &&
      (Math.abs(x.targetPrice / (4 * ref) - 1) <= 0.005 || Math.abs(x.targetPrice / (ref / 4) - 1) <= 0.005));
    if (base / r.price > 2 || base / r.price < 0.5 || onBound) want.push(d.ticker);
  }
  const flagged = allRows.filter((r) => r.outsideRange).map((r) => r.ticker).sort();
  assert.deepEqual(flagged, want.sort());
  assert.ok(flagged.includes("BMY")); // base and bull on the 4x cap, whatever the price
  // Names near the edge (within 0.5x..0.52x or 1.9x..2x) and on no bound stay unflagged.
  for (const r of allRows.filter((x) => !x.outsideRange && x.rangeRatio != null)) {
    assert.ok(r.rangeRatio >= 0.5 && r.rangeRatio <= 2, `${r.ticker} at ${r.rangeRatio}`);
  }
});

test("range flag through the whole page: 0.51x and 1.99x are inside, 0.49x and 2.01x outside", () => {
  const sealed = (ticker, base) => ({ ticker, decision: "AVOID", decisionDate: "2026-09-06", entryPrice: 100,
    scenarios: [{ name: "bear", targetPrice: 60 }, { name: "base", targetPrice: base }, { name: "bull", targetPrice: 300 }] });
  const cases = { IN_LO: 51, OUT_LO: 49, IN_HI: 199, OUT_HI: 201 };
  const b = classifyBook({ asOf: "2026-12-18",
    decisions: { rows: Object.entries(cases).map(([t, base]) => sealed(t, base)) },
    moves: { rows: Object.keys(cases).map((t) => ({ ticker: t, price: 100, pricedOn: "2026-12-17" })) } });
  const flagged = LISTS.flatMap((k) => b.lists[k]).filter((r) => r.outsideRange).map((r) => r.ticker).sort();
  assert.deepEqual(flagged, ["OUT_HI", "OUT_LO"]);
});

test("no buy is shown as a clean buy when its value is outside the model's range", () => {
  const buys = book.lists.buy;
  const firstFlagged = buys.findIndex((r) => r.outsideRange);
  if (firstFlagged >= 0) {
    assert.ok(buys.slice(firstFlagged).every((r) => r.outsideRange), "flagged buys are listed last");
    assert.match(book.headline, /\(\d+ outside the model's range\)/);
    for (const r of buys.filter((x) => x.outsideRange)) assert.ok(r.rangeNote, r.ticker);
  }
  for (const r of buys.filter((x) => !x.outsideRange && x.rangeRatio != null)) {
    assert.ok(r.rangeRatio <= 2 && r.rangeRatio >= 0.5, r.ticker);
  }
});

/* --------------------------------------------------- five-night stability -- */

const nights = (labels, start = 1) =>
  labels.map((label, i) => ({ night: `2026-12-${String(start + i).padStart(2, "0")}`, label }));

test("stableLabel: needs five nights of history, else null", () => {
  assert.equal(HOLD_NIGHTS, 5);
  assert.equal(stableLabel(nights(["AVOID", "AVOID", "AVOID", "AVOID"])), null);
  assert.equal(stableLabel([]), null);
  assert.equal(stableLabel(nights(["AVOID", "AVOID", "AVOID", "AVOID", "AVOID"])).label, "AVOID");
});

test("stableLabel: a new label shows only after holding five nights in a row", () => {
  const four = stableLabel(nights(["WAIT", "BUY", "BUY", "BUY", "BUY"]));
  assert.equal(four.label, "WAIT");
  assert.deepEqual(four.pending, { label: "BUY", nights: 4 });
  const five = stableLabel(nights(["WAIT", "BUY", "BUY", "BUY", "BUY", "BUY"]));
  assert.equal(five.label, "BUY");
  assert.equal(five.since, "2026-12-02");
  assert.equal(five.pending, null);
});

test("stableLabel: flipping on threshold noise never changes the shown label", () => {
  const noisy = stableLabel(nights(["AVOID", "WAIT", "AVOID", "WAIT", "WAIT", "AVOID", "WAIT", "WAIT", "WAIT", "WAIT", "AVOID"]));
  assert.equal(noisy.label, "AVOID");
  assert.equal(noisy.since, "2026-12-01");
  assert.equal(noisy.latest, "AVOID");
});

test("the nightly ledger drives the Now label once it has five nights, and not before", () => {
  const base = {
    asOf: "2026-12-16",
    decisions: { rows: [{ ticker: "X", decision: "AVOID", decisionDate: "2026-09-06", entryPrice: 100,
      scenarios: [{ name: "bear", targetPrice: 60 }, { name: "base", targetPrice: 90 }, { name: "bull", targetPrice: 130 }] }] },
    moves: { rows: [{ ticker: "X", price: 80, pricedOn: "2026-12-15" }] },
  };
  const ledger = (labels) => ({ rows: nights(labels, 10).map((n) => ({ ticker: "X", observedOn: n.night, label: n.label,
    price: 80, bearTarget: 60, baseTarget: 100, bullTarget: 130 })) });
  // Four nights: not enough; the sealed AVOID still decides.
  const short = classifyBook({ ...base, ledger: ledger(["BUY", "BUY", "BUY", "BUY"]) });
  assert.equal(short.stability.active, false);
  assert.equal(short.lists.avoid[0].ticker, "X");
  // Five nights of BUY: the nightly label is shown, with its own base target.
  const held = classifyBook({ ...base, ledger: ledger(["BUY", "BUY", "BUY", "BUY", "BUY"]) });
  assert.equal(held.stability.active, true);
  const r = held.lists.buy[0];
  assert.equal(r.ticker, "X");
  assert.equal(r.viewSource, "nightly");
  assert.equal(r.keyPrice, 100);
  // A two-night blip to NO ACTION does not move it off the buy list.
  const blip = classifyBook({ ...base, ledger: ledger(["BUY", "BUY", "BUY", "BUY", "BUY", "NO ACTION", "NO ACTION"]) });
  assert.equal(blip.lists.buy[0]?.ticker, "X");
  assert.deepEqual(blip.lists.buy[0].pendingLabel, { label: "NO_ACTION", nights: 2 });
});

test("stability is reported honestly for the real export", () => {
  const ledgerNights = new Set((snapshot.ledger?.rows || []).map((r) => r.ticker)).size;
  assert.equal(book.stability.active, ledgerNights > 0 && book.stability.namesCovered > 0);
  if (!snapshot.ledger) assert.equal(book.stability.active, false);
});

/* ------------------------------------------- the record: chance, since the call -- */

test("the chance baseline for this mostly-avoid mix is 55.7%", () => {
  const rows = callRecord(snapshot, quotes, bench);
  const s = recordSummary(snapshot, rows);
  const { buy, avoid } = s.chanceMix;
  assert.equal(buy + avoid, s.judged);
  assert.ok(Math.abs(s.chance - (buy * 0.431 + avoid * 0.569) / s.judged) < 1e-12);
  if (buy === 4 && avoid === 43) assert.equal((s.chance * 100).toFixed(1), "55.7");
  assert.ok(s.chance > 0.5 && s.chance < 0.569);
});

test("since the call: every sealed call is compared with SPY and its sector fund on the same close", () => {
  assert.ok(bench, "benchmarks for the since-the-call view");
  assert.equal(bench.now.date, book.freshness.pricedOn);
  const rows = callRecord(snapshot, quotes, bench);
  for (const r of rows) {
    assert.ok(r.vsSpySince != null && r.vsSectorSince != null, r.ticker);
    assert.ok(Math.abs(r.vsSpySince - (r.move - r.spySince)) < 1e-12);
  }
  const s = recordSummary(snapshot, rows).since;
  assert.equal(s.avoid.covered, s.avoid.calls);
  // Fixed by the 15 Dec close this build reads; the review's count was 6 of 22.
  if (bench.now.date === "2026-12-15") {
    assert.equal(s.avoid.lagSector, 6);
    assert.equal((s.spy * 100).toFixed(1), "-10.6");
  }
});

test("since the call: no benchmarks, or mismatched dates, means no figure rather than a guess", () => {
  const none = recordSummary(snapshot, callRecord(snapshot, quotes));
  assert.equal(none.since, null);
  const stale = { at: bench.at, now: { ...bench.now, date: "2026-12-01" } };
  assert.ok(callRecord(snapshot, quotes, stale).every((r) => r.vsSpySince == null));
});
