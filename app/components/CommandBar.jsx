"use client";

// The command bar. `[SECURITY] [FUNCTION]`, or a function alone.
//
// Bloomberg's real advantage is not any single function, it is that everything
// is two keystrokes away and the grammar transfers across securities. This
// copies the grammar and refuses the part that makes Bloomberg unlearnable:
// every mnemonic shows its plain-English name and a one-line description in
// typeahead, so the shortcut is discoverable rather than folklore.
//
// `/` focuses from anywhere. `Esc` always exits the current layer. Arrows and
// Enter select. Nothing here needs a mouse.

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

// Each function is a section: of the company page when a security is in
// context, of the book when none is. The bar routes; it no longer swaps
// panels in place, because everything about a name now lives on one page.
export const FUNCTIONS = [
  { code: "DEC", name: "Decision", blurb: "What to do, at what size, and what would prove it wrong", co: "verdict", book: "book" },
  { code: "COMM", name: "Committee", blurb: "The decision's evidence and dissent — what would prove it wrong, what could not be established", co: "verdict", book: "book" },
  { code: "AUDIT", name: "Data audit", blurb: "Which numbers can be leaned on, and what is missing", co: "audit", book: "book" },
  { code: "TRACK", name: "Track record", blurb: "Every sealed call and how it will be graded", co: "grading", book: "record" },
  { code: "WATCH", name: "Watchlist", blurb: "What must change before a name becomes investable", co: "invalidation", book: "changed" },
  { code: "TREND", name: "Price", blurb: "What the price is doing, and what following it has been worth", co: "price", book: "setups" },
  { code: "HISTORY", name: "Model history", blurb: "What the formula alone would have said on each past filing, and what the shares then did", co: "history", book: "backtest" },
  { code: "BACKTEST", name: "Backtest", blurb: "How the formula would have done across the cohort, and the pre-registered test", co: "history", book: "backtest" },
];

// Functions needing a security in context. The rest are portfolio-level and
// answer without one.
const NEEDS_SECURITY = new Set(["DEC", "COMM", "AUDIT", "HISTORY"]);

export default function CommandBar({ securities, onNavigate, context }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const input = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "/" && document.activeElement !== input.current) {
        e.preventDefault();
        input.current?.focus();
        setOpen(true);
      }
      if (e.key === "Escape") {
        setOpen(false);
        input.current?.blur();
        // Esc with nothing typed, away from the book, is "back to Today" --
        // the one thing Esc always did when panels swapped in place.
        if (!value && context && context !== "BOOK"
            && document.activeElement !== input.current) router.push("/");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [value, context, router]);

  const suggestions = useMemo(() => {
    const raw = value.trim().toUpperCase();
    const parts = raw.split(/\s+/).filter(Boolean);
    const [first, second] = parts;
    const out = [];
    const hit = securities.find((s) => s === first);

    // A matched security offers every function that takes one, so the grammar
    // is shown rather than remembered.
    if (hit) {
      const filter = (second || "").toUpperCase();
      for (const fn of FUNCTIONS) {
        if (!NEEDS_SECURITY.has(fn.code)) continue;
        if (filter && !fn.code.startsWith(filter) && !fn.name.toUpperCase().includes(filter)) continue;
        out.push({ label: `${hit} ${fn.code}`, name: fn.name, blurb: fn.blurb,
                   target: { security: hit, fn: fn.code } });
      }
      return out;
    }

    for (const s of securities) {
      if (!first || s.startsWith(first)) {
        out.push({ label: s, name: "Security",
                   blurb: "Opens the company page — or add a function to jump to a section",
                   target: { security: s, fn: "DEC" } });
      }
    }
    for (const fn of FUNCTIONS) {
      if (NEEDS_SECURITY.has(fn.code)) continue;
      if (!first || fn.code.startsWith(first) || fn.name.toUpperCase().includes(first)) {
        out.push({ label: fn.code, name: fn.name, blurb: fn.blurb,
                   target: { security: null, fn: fn.code } });
      }
    }
    return out.slice(0, 12);
  }, [value, securities]);

  function choose(item) {
    if (!item) return;
    if (onNavigate) onNavigate(item.target);
    else {
      const fn = FUNCTIONS.find((f) => f.code === item.target.fn);
      const { security } = item.target;
      router.push(security
        ? `/co/${security}#${fn?.co || "verdict"}`
        : `/more#${fn?.book || "book"}`);
    }
    setValue("");
    setOpen(false);
    input.current?.blur();
  }

  return (
    <div className="cmdwrap">
      <div className="cmdrow">
        <span className="cmdctx">{context || "—"}</span>
        <input
          ref={input}
          className="cmd"
          value={value}
          spellCheck={false}
          placeholder="AAPL DEC   ·   press / to focus"
          aria-label="Command bar"
          onChange={(e) => { setValue(e.target.value); setOpen(true); setCursor(0); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(c + 1, suggestions.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); choose(suggestions[cursor]); }
          }}
        />
        <span className="cmdhint">↑↓ select · ⏎ go · esc close</span>
      </div>

      {open && suggestions.length > 0 && (
        <ul className="cmdlist">
          {suggestions.map((s, i) => (
            <li key={s.label} className={i === cursor ? "on" : ""}
                onMouseEnter={() => setCursor(i)}
                onMouseDown={(e) => { e.preventDefault(); choose(s); }}>
              <span className="cmdcode">{s.label}</span>
              {/* The plain-English name beside the mnemonic: the whole
                  difference between a learnable command bar and Bloomberg's. */}
              <span className="cmdname">{s.name}</span>
              <span className="cmdblurb">{s.blurb}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
