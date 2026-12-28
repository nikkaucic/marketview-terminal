// The quiet macro line and the detail-sheet catalysts (lib/macro.js).
//
// Run with:  node --test lib/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import { AFTER_MS, HORIZON_MS, MAX_CATALYSTS, catalystsFor, etTime, macroLine, nextMacroEvent, pickMacroLine } from "./macro.js";

const T = (iso) => Date.parse(iso);
const C = (kind, label, at, extra = {}) => ({ kind, label, at, with: [], note: "Elevated volatility window", ...extra });
const MB = (candidates, extra = {}) => ({ v: 1, tz: "America/New_York", horizon_h: 48, stale: false, candidates, ...extra });

// The real candidates the engine exported on 2026-12-21 (Core PCE + GDP), plus
// the January events the official tier lists.
const REAL = MB([
  C("core_pce", "Core PCE", "2026-12-23T13:30:00Z", { with: ["GDP"], detail: { forecast: "0.2%", previous: "0.3%" } }),
]);
const JAN = MB([
  C("nfp", "Jobs report", "2027-01-08T13:30:00Z"),
  C("cpi", "CPI", "2027-01-13T13:30:00Z"),
  C("fomc_decision", "Fed decision", "2027-01-27T19:00:00Z"),
]);

test("acceptance: Dec 22 after 13:30 UTC shows exactly the PCE + GDP line", () => {
  assert.equal(pickMacroLine(REAL, T("2026-12-22T14:00:00Z")), "Core PCE + GDP tomorrow 8:30 AM ET · Elevated volatility window");
});

test("acceptance: on Dec 24, and on the real build day 49.7h out, nothing", () => {
  assert.equal(pickMacroLine(REAL, T("2026-12-24T09:00:00Z")), null);
  assert.equal(pickMacroLine(REAL, T("2026-12-21T11:48:00Z")), null);
});

test("quiet day: no candidate in 48h gives null", () => {
  assert.equal(pickMacroLine(JAN, T("2027-01-01T12:00:00Z")), null);
  assert.equal(pickMacroLine(MB([]), T("2027-01-01T12:00:00Z")), null);
});

test("the 48h edge: exactly 48h shows, a minute more does not", () => {
  const at = T("2027-01-13T13:30:00Z");
  assert.ok(pickMacroLine(JAN, at - HORIZON_MS));
  assert.equal(pickMacroLine(MB([JAN.candidates[1]]), at - HORIZON_MS - 60_000), null);
});

test("an event stays an hour, then vanishes without a rebuild", () => {
  const at = T("2026-12-23T13:30:00Z");
  assert.equal(pickMacroLine(REAL, at + 30 * 60_000), "Core PCE + GDP released 8:30 AM ET · Elevated volatility window");
  assert.ok(pickMacroLine(REAL, at + AFTER_MS));
  assert.equal(pickMacroLine(REAL, at + AFTER_MS + 1000), null);
});

test("times are on the New York clock, DST-aware: CPI is 8:30 AM ET winter and summer", () => {
  assert.equal(pickMacroLine(JAN, T("2027-01-12T10:00:00Z")), "CPI tomorrow 8:30 AM ET · Elevated volatility window");
  const summer = MB([C("cpi", "CPI", "2027-07-14T12:30:00Z")]);
  assert.equal(pickMacroLine(summer, T("2027-07-13T10:00:00Z")), "CPI tomorrow 8:30 AM ET · Elevated volatility window");
});

test("today, tomorrow and a weekday name follow the New York calendar", () => {
  assert.equal(pickMacroLine(JAN, T("2027-01-26T20:00:00Z")), "Fed decision tomorrow 2:00 PM ET · Elevated volatility window");
  assert.equal(pickMacroLine(JAN, T("2027-01-27T15:00:00Z")), "Fed decision today 2:00 PM ET · Elevated volatility window");
  // 03:00 UTC Jan 12 is still Jan 11 in New York, so Jan 13 is two days out: "Wed".
  assert.equal(pickMacroLine(JAN, T("2027-01-12T03:00:00Z")), "CPI Wed 8:30 AM ET · Elevated volatility window");
  const fri = MB([C("nfp", "Jobs report", "2027-01-08T13:30:00Z")]);
  assert.equal(pickMacroLine(fri, T("2027-01-06T15:00:00Z")), "Jobs report Fri 8:30 AM ET · Elevated volatility window");
  assert.equal(etTime(T("2027-01-27T19:30:00Z")), "2:30 PM");
});

test("stale, missing or wrong-version exports give null, never a quiet-day claim", () => {
  const now = T("2026-12-22T14:00:00Z");
  assert.equal(pickMacroLine({ ...REAL, stale: true }, now), null);
  assert.equal(pickMacroLine({ ...REAL, stale: undefined }, now), null);
  assert.equal(pickMacroLine({ ...REAL, v: 2 }, now), null);
  assert.equal(pickMacroLine(null, now), null);
  assert.equal(pickMacroLine(undefined, now), null);
  assert.equal(pickMacroLine({ v: 1, stale: false }, now), null);
  assert.equal(pickMacroLine(REAL, Number.NaN), null);
});

test("at most one line: the earliest event wins, ties go to priority", () => {
  const many = MB([
    C("ppi", "PPI", "2027-01-14T13:30:00Z"),
    C("cpi", "CPI", "2027-01-13T13:30:00Z"),
    C("fed_chair", "Fed Chair speech", "2027-01-13T13:30:00Z"),
  ]);
  const line = pickMacroLine(many, T("2027-01-12T10:00:00Z"));
  assert.equal(typeof line, "string");
  assert.equal(line, "CPI tomorrow 8:30 AM ET · Elevated volatility window");
  assert.equal(line.split("\n").length, 1);
});

test("co-timed events are one line with the second named", () => {
  assert.match(pickMacroLine(REAL, T("2026-12-23T08:00:00Z")), /^Core PCE \+ GDP today 8:30 AM ET/);
});

test("the tap detail travels with the line", () => {
  const m = macroLine(REAL, T("2026-12-22T14:00:00Z"));
  assert.deepEqual(m.detail, { forecast: "0.2%", previous: "0.3%" });
  assert.equal(m.kind, "core_pce");
});

test("malformed candidates are skipped, not thrown on", () => {
  const bad = MB([{}, { label: "X", at: "not a date" }, null, C("cpi", "CPI", "2027-01-13T13:30:00Z")]);
  assert.equal(pickMacroLine(bad, T("2027-01-12T10:00:00Z")), "CPI tomorrow 8:30 AM ET · Elevated volatility window");
});

// ------------------------------------------------------------- next event card

test("next event: a released event is never shown; a quiet week falls through to next_event", () => {
  const now = T("2026-12-28T09:00:00Z");
  const past = [{ event: "Core PCE + GDP", at: "2026-12-23T13:30:00Z", status: "graded" }];
  const mb = MB([], { next_event: C("nfp", "Jobs report", "2027-01-08T13:30:00Z") });
  assert.deepEqual(nextMacroEvent(past, mb, now), { event: "Jobs report", at: "2027-01-08T13:30:00Z", consensus: null, fund: null });
});

test("next event: a pending prediction wins when it is the earliest, and carries the fund call", () => {
  const now = T("2027-01-12T10:00:00Z");
  const preds = [{ event: "CPI", at: "2027-01-13T13:30:00Z", status: "pending", consensus: "0.3%", fund: "0.3%" }];
  assert.deepEqual(nextMacroEvent(preds, JAN, now), { event: "CPI", at: "2027-01-13T13:30:00Z", consensus: "0.3%", fund: "0.3%" });
});

test("next event: nothing ahead, or a stale calendar, gives null (neutral card)", () => {
  const now = T("2027-03-01T00:00:00Z");
  assert.equal(nextMacroEvent([], JAN, now), null);
  assert.equal(nextMacroEvent([], { ...JAN, stale: true }, T("2027-01-01T00:00:00Z")), null);
  assert.equal(nextMacroEvent(null, null, now), null);
  assert.equal(nextMacroEvent([], JAN, Number.NaN), null);
});

// ------------------------------------------------------------------ catalysts

const CTX = {
  catalysts: {
    GILD: [1, 2, 3, 4, 5].map((i) => ({ kind: "news", text: `n${i}`, source: "Yahoo Finance", url: `https://y/${i}`, date: "2026-12-21", expires: "2026-12-26" })),
    JNJ: [{ kind: "filing", text: "8-K Dec 14: officer or director change (Item 5.02)", source: "SEC", url: "https://www.sec.gov/x", date: "2026-12-14", expires: "2026-12-21" }],
    T: [
      { kind: "news", text: "no source", source: "", expires: "2026-12-30" },
      { kind: "news", text: "bad url", source: "X", url: "javascript:alert(1)", expires: "2026-12-30" },
    ],
  },
};

test("at most three catalysts per ticker", () => {
  const got = catalystsFor(CTX, "GILD", T("2026-12-22T00:00:00Z"));
  assert.equal(got.length, MAX_CATALYSTS);
  assert.deepEqual(got.map((c) => c.text), ["n1", "n2", "n3"]);
});

test("an expired catalyst is hidden client-side; expires is inclusive", () => {
  assert.equal(catalystsFor(CTX, "JNJ", T("2026-12-21T23:00:00Z")).length, 1);
  assert.equal(catalystsFor(CTX, "JNJ", T("2026-12-22T00:00:01Z")).length, 0);
});

test("no source -> not shown; a non-http url is dropped, the bullet kept", () => {
  const got = catalystsFor(CTX, "T", T("2026-12-22T00:00:00Z"));
  assert.deepEqual(got.map((c) => [c.text, c.url]), [["bad url", null]]);
});

test("absent context or ticker gives an empty list", () => {
  assert.deepEqual(catalystsFor(null, "GILD", 0), []);
  assert.deepEqual(catalystsFor({}, "GILD", 0), []);
  assert.deepEqual(catalystsFor(CTX, "AAPL", 0), []);
});
