"use client";

import { useState } from "react";

/**
 * The price, drawn from the store's own bars, with this decision marked on it.
 *
 * Not an embedded chart from a price vendor. The marks are measured against
 * these bars, so a chart drawn from anywhere else could disagree with the
 * verdict printed beside it and the page would have no way to say which was
 * right. These are also split-adjusted by the same machinery the resolver uses
 * — the difference is not cosmetic: XLK's 2:1 split in December 2025 turns a
 * −14.9% year into +70.2%, and a generic widget draws whichever its vendor
 * happened to serve.
 *
 * What a vendor's chart cannot show is the part that matters here: the day the
 * thesis was sealed, the price it was sealed at, the level that would make it
 * worth acting on, and where the three cases put the price a year out. Those
 * are the decision, and they are why this exists.
 */

const fmt = (v) =>
  v == null ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: 2 });

export default function PriceChart({ decision, watch }) {
  const [hover, setHover] = useState(null);
  const history = decision.priceHistory || [];
  if (history.length < 2) return null;

  const W = 700;
  const H = 260;
  const L = 46;
  // Wide enough for the longest level label -- "worth a look 152.96" -- which
  // ran off the right edge at 76.
  const R = 132;
  const T = 16;
  const B = 30;

  const sealed = decision.decisionDate;
  const entry = decision.entryPrice;
  const trigger = watch?.triggerPrice ?? null;
  const targets = (decision.scenarios || []).map((s) => s.targetPrice);

  // The vertical scale has to hold the price path *and* every level drawn on
  // it. A target above the top of the axis is a target the reader cannot see.
  const closes = history.map((p) => p.c);
  const all = [...closes, entry, trigger, ...targets].filter((v) => v != null);
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pad = (hi - lo) * 0.06 || 1;
  const y = (v) => T + (1 - (v - (lo - pad)) / (hi - lo + pad * 2)) * (H - T - B);
  const x = (i) => L + (i / (history.length - 1)) * (W - L - R);

  const path = history.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.c)}`).join(" ");
  // The thesis can be sealed after the last bar the store holds: PEP was sealed
  // 2026-09-06 against a series ending 2026-09-04. `findIndex` returns -1 then,
  // and the line simply did not draw -- so the one mark that says "everything
  // right of here is the test" was missing from exactly the decisions that have
  // no test period yet. Pinned to the right edge instead, which is true.
  const found = history.findIndex((p) => p.d >= sealed);
  const sealedIndex = found === -1 ? history.length - 1 : found;
  const sealedIsFuture = found === -1;
  const last = history[history.length - 1];

  const levels = [
    entry != null && { v: entry, label: "sealed at", colour: "var(--text-dim)" },
    trigger != null && { v: trigger, label: "worth a look", colour: "var(--accent)" },
    ...(decision.scenarios || []).map((s) => ({
      v: s.targetPrice,
      label: s.name,
      colour:
        s.name === "bear" ? "var(--red)" : s.name === "bull" ? "var(--green)" : "var(--blue)",
    })),
  ].filter(Boolean);

  const onMove = (e) => {
    // Client pixels -> viewBox units -> position along the *plot*, which is not
    // the whole box.
    //
    // This mapped the full SVG width onto the data range, and the data occupies
    // only x in [L, W - R] -- 46px of axis labels on the left and 132px of level
    // labels on the right, so 75% of a 700-wide viewBox. The marker therefore
    // drifted further from the cursor the further right you moved, by up to a
    // quarter of the chart.
    const box = e.currentTarget.getBoundingClientRect();
    const inViewBox = ((e.clientX - box.left) / box.width) * W;
    const along = (inViewBox - L) / (W - L - R);
    const i = Math.round(along * (history.length - 1));
    if (i >= 0 && i < history.length) setHover({ i, x: e.clientX, y: e.clientY });
  };

  return (
    <figure className="pricechart">
      <div className="chart-scroll">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img"
             onMouseMove={onMove} onMouseLeave={() => setHover(null)}
             aria-label={`${decision.ticker} weekly close from ${history[0].d} to ${last.d}, with the sealed price and scenario targets marked`}>
          {/* Levels first, so the price line sits on top of them. */}
          {levels.map((lv, n) => (
            <g key={`${lv.label}-${n}`}>
              <line x1={L} x2={W - R} y1={y(lv.v)} y2={y(lv.v)}
                    stroke={lv.colour} strokeWidth="1" strokeDasharray="4 4"
                    opacity="0.55" />
              <text x={W - R + 6} y={y(lv.v) + 3.5} fill={lv.colour} fontSize="10"
                    fontFamily="var(--mono)">
                {lv.label} {fmt(lv.v)}
              </text>
            </g>
          ))}

          {/* The day the thesis was sealed. Everything left of it is what the
              engine could see; everything right of it is the test. */}
          {sealedIndex > 0 && (
            <g>
              <line x1={x(sealedIndex)} x2={x(sealedIndex)} y1={T} y2={H - B}
                    stroke="var(--text)" strokeWidth="1" opacity="0.5" />
              <text x={x(sealedIndex) - 5} y={T + 10} fill="var(--text-dim)"
                    fontSize="9.5" textAnchor="end" fontFamily="var(--mono)">
                sealed {sealed}
              </text>
            </g>
          )}

          <path d={path} fill="none" stroke="var(--text)" strokeWidth="1.6"
                strokeLinejoin="round" opacity="0.9" />

          {hover && (
            <g>
              <line x1={x(hover.i)} x2={x(hover.i)} y1={T} y2={H - B}
                    stroke="var(--text-dim)" strokeWidth="1" />
              <circle cx={x(hover.i)} cy={y(history[hover.i].c)} r="3.5"
                      fill="var(--accent)" stroke="var(--panel)" strokeWidth="2" />
            </g>
          )}

          <text x={L} y={H - 10} fill="var(--text-faint)" fontSize="9.5"
                fontFamily="var(--mono)">{history[0].d}</text>
          <text x={W - R} y={H - 10} fill="var(--text-faint)" fontSize="9.5"
                textAnchor="end" fontFamily="var(--mono)">{last.d}</text>
        </svg>
      </div>

      {hover && (
        <div className="tip" style={{ left: hover.x + 12, top: hover.y - 34 }}>
          {history[hover.i].d} · {fmt(history[hover.i].c)}
        </div>
      )}

      <figcaption className="sub">
        Weekly close from MarketView' own price store — the same
        split-adjusted series the marks are measured against, not a chart
        vendor's. Everything left of the sealed line is what the engine could
        see when it decided; everything right of it is the test.
        {sealedIsFuture &&
          " This thesis was sealed after the last price held, so there is no test period on this chart yet."}
      </figcaption>
    </figure>
  );
}
