"use client";

import { useEffect, useRef, useState } from "react";

// A daily candlestick chart with the call's levels, on TradingView Lightweight
// Charts v5 (Apache-2.0). Classic candles: green when the day closed up, red
// when it closed down. Levels are 1px price lines with a right-axis tag in the
// line's colour: the entry (Buy up to / Trigger) is the brand cobalt and solid,
// the target dashed green, the stop dashed red. Level NAMES sit as HTML labels
// in the empty space right of the last bar, never on the candles and never
// squeezed into the axis. Axis ticks near a level are suppressed, so a tag
// never half-covers a tick. No gridlines: the levels are the gridlines.
// The library draws at the device pixel ratio itself (true retina).

export const CANDLE_UP = "#1F9D55";
export const CANDLE_DOWN = "#E5484D";
export const LEVEL = { entry: "#2747C9", target: "#157347", stop: "#B4253A", base: "#77736D" };
// The 200-day average: a thin warm-grey curve, the trend regime, never a stop.
export const MA_COLOR = "#9A958D";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LABEL_ROOM = 78; // px of empty space kept right of the last bar for level names

// True retina. Lightweight Charts sizes its canvases from ResizeObserver's
// devicePixelContentBoxSize. Some engines (headless Chromium under device
// emulation, a few embedded webviews) report that box at CSS size while
// devicePixelRatio is 2, and the chart then paints a 1x bitmap that the screen
// upscales into blur. This corrects exactly that case -- a device box equal to
// the CSS box when the ratio is above 1 -- and passes every other entry
// through untouched, so on a correctly reporting device it does nothing.
let dprFixed = false;
function ensureDprFix() {
  if (dprFixed || typeof window === "undefined") return;
  dprFixed = true;
  const RO = window.ResizeObserver;
  if (!RO) return;
  window.ResizeObserver = class extends RO {
    constructor(cb) {
      super((entries, obs) => cb(entries.map((e) => {
        const dpr = window.devicePixelRatio || 1;
        const d = e.devicePixelContentBoxSize?.[0];
        const c = e.contentBoxSize?.[0];
        if (dpr === 1 || !d || !c || Math.abs(d.inlineSize - c.inlineSize * dpr) < 1) return e;
        const size = [{ inlineSize: Math.round(c.inlineSize * dpr), blockSize: Math.round(c.blockSize * dpr) }];
        return new Proxy(e, { get: (t, k) => (k === "devicePixelContentBoxSize" ? size : (typeof t[k] === "function" ? t[k].bind(t) : t[k])) });
      }), obs));
    }
  };
}

const cache = new Map();
export function loadBars(t) {
  if (!cache.has(t)) {
    cache.set(t, fetch(`/bars/${encodeURIComponent(t)}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`bars ${t}: HTTP ${r.status}`))))
      .then((j) => j.bars.map(([time, open, high, low, close]) => ({ time, open, high, low, close })))
      .catch((e) => { cache.delete(t); throw e; }));
  }
  return cache.get(t);
}

export default function LevelChart({ ticker, levels = [], zone = null, show = 126, height = 320, axisW = 64, ma = 0, label }) {
  const wrapRef = useRef(null);
  const [state, setState] = useState("loading");

  useEffect(() => {
    let dead = false;
    let chart = null;
    let ro = null;
    const wrap = wrapRef.current;
    if (!wrap) return undefined;

    (async () => {
      let bars;
      let LWC;
      try {
        [bars, LWC] = await Promise.all([loadBars(ticker), import("lightweight-charts")]);
      } catch {
        if (!dead) setState("error");
        return;
      }
      if (dead) return;
      wrap.querySelectorAll(".lc-host, .lc-zone, .lc-lvl").forEach((el) => el.remove());
      ensureDprFix();

      const n = bars.length;
      const vis = bars.slice(Math.max(0, n - show));
      const last = bars[n - 1].close;
      const lo = Math.min(...vis.map((b) => b.low), ...levels.map((l) => l.price));
      const hi = Math.max(...vis.map((b) => b.high), ...levels.map((l) => l.price));
      const span = hi - lo || 1;
      const near = (p) => levels.some((l) => Math.abs(l.price - p) < span * 0.075) || Math.abs(last - p) < span * 0.06;
      const marks = new Set([...levels.map((l) => l.price.toFixed(2)), last.toFixed(2)]);
      const tick = (p) => (Math.abs(p) >= 100 ? String(Math.round(p)) : Math.abs(p) >= 10 ? (Math.round(p * 10) / 10).toString() : p.toFixed(2));

      const host = document.createElement("div");
      host.className = "lc-host";
      wrap.appendChild(host);
      const width = wrap.clientWidth;
      const visCount = Math.min(show, n);
      const rightOffset = Math.max(4, Math.ceil((LABEL_ROOM * visCount) / Math.max(120, width - axisW - LABEL_ROOM)));

      chart = LWC.createChart(host, {
        width, height,
        layout: {
          background: { type: LWC.ColorType.Solid, color: "rgba(0,0,0,0)" }, textColor: "#A8A49D",
          fontFamily: "var(--font-sans), Inter, system-ui, sans-serif", fontSize: 11, attributionLogo: false,
        },
        grid: { vertLines: { visible: false }, horzLines: { visible: false } },
        rightPriceScale: { borderVisible: false, ticksVisible: false, scaleMargins: { top: 0.09, bottom: 0.07 }, minimumWidth: axisW },
        timeScale: {
          borderVisible: false, ticksVisible: false, rightOffset, fixLeftEdge: false, lockVisibleTimeRangeOnResize: true,
          tickMarkFormatter: (t, type) => {
            const m = typeof t === "string" ? +t.slice(5, 7) : t.month;
            const y = typeof t === "string" ? t.slice(0, 4) : t.year;
            if (type === 0) return String(y);
            if (type === 1) return MONTHS[m - 1];
            return "";
          },
        },
        crosshair: { mode: LWC.CrosshairMode.Hidden },
        handleScroll: false, handleScale: false,
        localization: {
          priceFormatter: (p) => {
            const s = p.toFixed(2);
            if (marks.has(s)) return Number(s).toLocaleString("en-US", { minimumFractionDigits: 2 });
            return near(p) || p > hi || p < lo ? "" : tick(p);
          },
        },
      });
      const series = chart.addSeries(LWC.CandlestickSeries, {
        upColor: CANDLE_UP, borderUpColor: CANDLE_UP, wickUpColor: CANDLE_UP,
        downColor: CANDLE_DOWN, borderDownColor: CANDLE_DOWN, wickDownColor: CANDLE_DOWN,
        borderVisible: true, priceLineVisible: false, lastValueVisible: false,
        autoscaleInfoProvider: (orig) => {
          const r = orig();
          if (r) {
            r.priceRange.minValue = Math.min(r.priceRange.minValue, lo);
            r.priceRange.maxValue = Math.max(r.priceRange.maxValue, hi);
          }
          return r;
        },
      });
      series.setData(bars);
      // Moving average (e.g. 200d) as a curve, excluded from autoscale so a far-off
      // average never squashes the candles and the levels.
      let maSeries = null;
      let maLast = null;
      if (ma > 1 && n > ma) {
        const pts = [];
        let sum = 0;
        for (let i = 0; i < n; i++) {
          sum += bars[i].close;
          if (i >= ma) sum -= bars[i - ma].close;
          if (i >= ma - 1) pts.push({ time: bars[i].time, value: sum / ma });
        }
        maSeries = chart.addSeries(LWC.LineSeries, {
          color: MA_COLOR, lineWidth: 1, lineStyle: LWC.LineStyle.Solid, priceLineVisible: false, lastValueVisible: false,
          crosshairMarkerVisible: false, autoscaleInfoProvider: () => null,
        });
        maSeries.setData(pts);
        maLast = pts.at(-1)?.value ?? null;
      }
      for (const l of levels) {
        series.createPriceLine({
          price: l.price, color: l.color, lineWidth: 1,
          lineStyle: l.solid ? LWC.LineStyle.Solid : LWC.LineStyle.Dashed,
          axisLabelVisible: true, title: "", axisLabelColor: l.color, axisLabelTextColor: "#FFFFFF",
        });
      }
      series.createPriceLine({ price: last, lineVisible: false, axisLabelVisible: true, title: "", axisLabelColor: "#EEECE8", axisLabelTextColor: "#1A1917" });
      chart.timeScale().setVisibleLogicalRange({ from: n - visCount, to: n - 1 + rightOffset });

      // After layout: the entry-zone band and the level names.
      const place = () => {
        if (dead || !chart) return;
        wrap.querySelectorAll(".lc-zone, .lc-lvl").forEach((el) => el.remove());
        const paneW = wrap.clientWidth - chart.priceScale("right").width();
        const lastX = chart.timeScale().logicalToCoordinate(n - 1) ?? paneW - LABEL_ROOM;
        if (zone) {
          const y1 = series.priceToCoordinate(zone[0]);
          const y2 = series.priceToCoordinate(zone[1]);
          if (y1 != null && y2 != null) {
            const z = document.createElement("div");
            z.className = "lc-zone";
            Object.assign(z.style, { top: `${Math.min(y1, y2)}px`, height: `${Math.abs(y2 - y1)}px`, width: `${paneW}px` });
            wrap.appendChild(z);
          }
        }
        // Names above their line (the stop below), then pushed apart so no two touch.
        const named = [...levels];
        if (maLast != null && maLast > lo && maLast < hi) named.push({ price: maLast, title: "200d avg", color: MA_COLOR, below: maLast < last });
        const boxes = named.map((l) => {
          const y = series.priceToCoordinate(l.price);
          return { l, top: l.below ? y + 3 : y - 17, h: 14 };
        }).filter((b) => Number.isFinite(b.top)).sort((a, b) => a.top - b.top);
        for (let i = 1; i < boxes.length; i++) {
          const prev = boxes[i - 1];
          if (boxes[i].top < prev.top + prev.h + 2) boxes[i].top = prev.top + prev.h + 2;
        }
        for (const b of boxes) {
          const t = document.createElement("div");
          t.className = "lc-lvl";
          t.textContent = b.l.title;
          t.style.color = b.l.color;
          t.style.top = `${Math.max(0, Math.min(height - 16, b.top))}px`;
          t.style.left = `${lastX + 10}px`;
          wrap.appendChild(t);
          const over = lastX + 10 + t.offsetWidth - (paneW - 6);
          if (over > 0) t.style.left = `${lastX + 10 - over}px`;
        }
      };
      requestAnimationFrame(() => requestAnimationFrame(() => {
        place();
        if (!dead) {
          setState("ready");
          wrap.dataset.ready = "1";
        }
      }));

      let lastW = width;
      ro = new ResizeObserver(() => {
        const w = wrap.clientWidth;
        if (!chart || Math.abs(w - lastW) < 1) return;
        lastW = w;
        chart.applyOptions({ width: w });
        chart.timeScale().setVisibleLogicalRange({ from: n - visCount, to: n - 1 + rightOffset });
        requestAnimationFrame(place);
      });
      ro.observe(wrap);
    })();

    return () => {
      dead = true;
      ro?.disconnect();
      chart?.remove();
      chart = null;
      if (wrap) delete wrap.dataset.ready;
    };
    // levels/zone are rebuilt by the parent per ticker; their JSON is the dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticker, show, height, axisW, ma, JSON.stringify(levels), JSON.stringify(zone)]);

  return (
    <div className="lc" ref={wrapRef} style={{ height }} role="img"
         aria-label={label || `${ticker} daily candlestick chart`} data-ticker={ticker} data-state={state}>
      {state === "error" && <p className="lc-msg">No daily bars for {ticker} in this build.</p>}
    </div>
  );
}
