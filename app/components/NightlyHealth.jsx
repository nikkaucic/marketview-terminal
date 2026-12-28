"use client";

import { useEffect, useState } from "react";

// Whether the machine behind this page is still doing its job.
//
// The pass notifies the desktop it runs on, which is fine while that desktop
// is a laptop somebody uses. It is worth nothing once the pass lives on a PC
// in another room: a toast on a screen nobody looks at is not an alarm. This
// is the copy that travels — a night that failed is visible wherever the page
// is read, on a phone, the next morning.
//
// Two different failures, and the second cannot be reported by the thing that
// failed:
//
//   1. The pass ran and something went wrong. It recorded that, and the next
//      snapshot carries it. `snapshot.nightly` is that record — of the
//      *previous* pass, since this snapshot is a step inside the current one.
//   2. The pass did not run at all — the PC was off, the disk was full, the
//      record was claimed by another machine. Nothing is written, nothing is
//      published, and the page simply stops changing. So the age of the
//      snapshot is checked here, in the browser, against the clock of whoever
//      is reading it.
//
// Silent when all is well. A banner shown every night is one nobody reads.
//
// The page is static, so the server renders it once at build time and the
// browser hydrates it days later. The reader's clock must therefore be read
// only after mount (useEffect): reading Date.now() during render made the
// server HTML (no banner) and the first client render (banner, once >36h
// had passed) disagree -- React error #418. The record of the last pass is
// `nightly.rows` ({outcome, critical, unreachable, ...}); older exports put
// those fields at the top level, so both are accepted.

const HOURS = 36; // A day plus the margin of a late pass and a slow deploy.
const RECHECK_MS = 10 * 60_000;

export function hoursSince(iso, nowMs) {
  const then = Date.parse(iso);
  return Number.isNaN(then) || !Number.isFinite(nowMs) ? null : (nowMs - then) / 3_600_000;
}

/** The previous pass's record, from `{ok, rows: {...}}` or a flat legacy object. */
export function lastPass(nightly) {
  if (!nightly || nightly.ok === false) return null;
  const r = nightly.rows && typeof nightly.rows === "object" && !Array.isArray(nightly.rows) ? nightly.rows : nightly;
  return r;
}

export default function NightlyHealth({ nightly, builtAt }) {
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), RECHECK_MS);
    return () => clearInterval(id);
  }, []);

  const age = builtAt && now != null ? hoursSince(builtAt, now) : null;
  const stale = age != null && age > HOURS;
  const last = lastPass(nightly);
  const offline = last?.outcome === "offline";
  const broke = Array.isArray(last?.critical) && last.critical.length ? last.critical : null;

  if (!stale && !offline && !broke) return null;

  return (
    <div className="nightly-alert" role="status">
      <b>The record behind this page</b>{" "}
      {stale && (
        <>
          has not been rebuilt for {Math.floor(age / 24)} day
          {Math.floor(age / 24) === 1 ? "" : "s"} — the machine that updates it
          may be off or offline. Everything below is as of{" "}
          {builtAt.slice(0, 10)} and is not wrong, only old.{" "}
        </>
      )}
      {!stale && offline && (
        <>
          could not reach the internet on its last run
          {last.unreachable?.length ? ` (${last.unreachable.join(", ")})` : ""}, so
          nothing was fetched and no prices were updated. Figures below are from
          the run before it.{" "}
        </>
      )}
      {!stale && !offline && broke && (
        <>
          finished its last run with {broke.join(" and ")} failing, so the parts
          of this page they feed may be a day behind.{" "}
        </>
      )}
      <span className="sub">
        Said here because the machine cannot tell you itself: a page that has
        quietly stopped updating looks exactly like one where nothing happened.
      </span>
    </div>
  );
}
