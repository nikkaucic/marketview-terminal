"use client";

import { useEffect, useState } from "react";

import { macroLine } from "@/lib/macro";

// One quiet line above the Today headline, and only while a USD high-impact
// event is <= 48h away (lib/macro.js decides, against the reader's clock).
// Renders nothing on the server and on first paint -- the build cannot know
// when the page will be read -- then re-checks every five minutes, so the line
// appears and disappears on time between nightly builds. Quiet or stale day:
// no DOM node at all. Display only: it never changes a list or a level.

const RECHECK_MS = 5 * 60_000;

export default function MacroLine({ macro }) {
  const [now, setNow] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), RECHECK_MS);
    return () => clearInterval(id);
  }, []);
  if (now == null) return null;
  const m = macroLine(macro, now);
  if (!m) return null;
  const d = m.detail || {};
  const facts = [
    d.forecast ? `Forecast ${d.forecast}` : null,
    d.previous ? `previous ${d.previous}` : null,
    d.odds || null,
  ].filter(Boolean);
  return (
    <div className="bb-macro" data-testid="macro-line">
      {facts.length ? (
        <button type="button" className="bb-macro-line" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{m.text}</button>
      ) : (
        <p className="bb-macro-line">{m.text}</p>
      )}
      {open && facts.length > 0 && (
        <p className="bb-macro-detail">{facts.join(" · ")}. Timing context only: the lists and levels are unchanged.</p>
      )}
    </div>
  );
}
