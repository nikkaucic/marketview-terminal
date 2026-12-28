"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import LevelChart, { LEVEL, MA_COLOR } from "@/app/components/marketview/LevelChart";
import NewsMacro, { Countdown, eventWhen } from "@/app/components/marketview/NewsMacro";
import { catalystsFor, nextMacroEvent } from "@/lib/macro";

// MarketView, Today: a wide, light hedge-fund terminal.
//
// Desktop (>= 1024px) is a split workspace inside one wide container
// (min(1520px, 96%)): on the left the paper book strip and the Buy now / Soon
// / Close tables on one shared column grid; on the right a STICKY desk pane,
// locked to the viewport, with the active ticker's chart, levels and desk
// breakdown (PM call, papers, technical structure, catalysts, sealed
// contract). Clicking any row -- even far down, in Close -- switches the pane
// in view, with a brief flash so the change is unmistakable. Under the lists,
// still beside the sticky desk, the News & Macro desk: event predictions and
// the news feed, whose ticker tags switch the desk too.
//
// Narrow screens (< 1024px) keep one column: the chart above the lists, and a
// bottom sheet with the full desk breakdown when a row is tapped.
//
// Lists and reasons come from lib/simple.js via lib/marketview.js; levels from
// lib/levels.js (stops are always under the price); desks from lib/desks.js.
// This file only lays them out.

const MINUS = "−";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const FULL_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const px = (v) => (num(v) == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const usd = (v) => (num(v) == null ? "—" : `$${Math.round(v).toLocaleString("en-US")}`);
const pct = (f, d = 1) => {
  if (num(f) == null) return "—";
  const s = Math.abs(f * 100).toFixed(d);
  return Number(s) === 0 ? `${(0).toFixed(d)}%` : `${f > 0 ? "+" : MINUS}${s}%`;
};
/** Percent-unit figure (4.25 = 4.25%) with sign. */
const pp = (v, d = 2) => (num(v) == null ? "—" : `${v > 0 ? "+" : v < 0 ? MINUS : ""}${Math.abs(v).toFixed(d)}%`);
const big = (f) => (num(f) != null && Math.abs(f) >= 1 ? pct(f, 0) : pct(f));
const d0 = (iso) => {
  if (!iso) return "—";
  const [, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
};
const dY = (iso) => (iso ? `${d0(iso)}, ${iso.slice(0, 4)}` : "—");
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const longDate = (iso) => {
  if (!iso) return "";
  const dt = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return `${DAYS[dt.getUTCDay()]}, ${FULL_MONTHS[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
};

export const GROUPS = {
  buy: { label: "Buy now", tone: "buy", rule: "Buy view, price under value", cols: ["Buy up to", "Stop", "Target", "Upside"], m: [0, 1, 2] },
  wait: { label: "Soon", tone: "soon", rule: "Buy when price hits trigger", cols: ["Trigger", "", "", "To trigger"], m: [null, 0, 3] },
  sell: { label: "Close", tone: "close", rule: "The call changed: sell", cols: ["Called", "Now", "Base value", "vs base"], m: [0, 1, 2] },
  avoid: { label: "Avoid", tone: "avoid", rule: "Overpriced or too uncertain", cols: ["Look below", "", "Base value", "vs base"], m: [0, 2, 3], fold: true },
  unclear: { label: "No clear call", tone: "avoid", rule: "Nothing to act on yet", cols: ["", "", "Base value", "vs base"], m: [null, 2, 3], fold: true },
};
const ORDER = ["buy", "wait", "sell", "avoid", "unclear"];
const TF = [["1M", 21], ["3M", 63], ["6M", 126], ["1Y", 252]];
const STOP_HOW = { swing_atr: "Nearest swing low less ½ ATR", atr: "2.5 ATR under the price (no swing low below)", paper_book: "Paper book stop" };

function useMedia(q) {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(q);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(q).matches,
    () => false,
  );
}

/**
 * Distance from the price down to a Soon trigger, as a plain fall: "↓ 6.2%"
 * rather than a signed "-6.2%" under an "Away" header. At or under the
 * trigger it says so instead of printing a positive number that reads as
 * upside.
 */
function toTrigger(lv) {
  if (lv.trigger == null || num(lv.away) == null) return { v: "—", cls: "dash" };
  if (lv.away >= 0) return { v: "At trigger", cls: "key" };
  return { v: `↓ ${(Math.abs(lv.away) * 100).toFixed(1)}%`, cls: "" };
}

/** The four figures a row shows, by list. Each: { v, cls } or null for an empty cell. */
function cells(r) {
  const lv = r.lv;
  const C = (v, cls = "") => ({ v, cls });
  if (r.list === "buy") {
    // A base-case value outside the model's range is a rough guess, not a
    // target: the row shows no target or upside for it (the detail sheet
    // explains), rather than a confident-looking +300% figure.
    const ok = lv.target != null;
    return [
      lv.buyUpTo != null ? C(px(lv.buyUpTo), "key") : C("—", "dash"),
      lv.stop != null && lv.stop < lv.price ? C(px(lv.stop), "stop") : C("—", "dash"),
      ok ? C(px(lv.target)) : C("—", "dash"),
      ok && lv.upside != null ? C(big(lv.upside)) : C("—", "dash"),
    ];
  }
  if (r.list === "wait") return [lv.trigger != null ? C(px(lv.trigger), "key") : C("—", "dash"), null, null, toTrigger(lv)];
  if (r.list === "sell") return [C(r.wasWord ? cap(r.wasWord) : "Buy"), C(cap(r.nowWord)), lv.base != null ? C(px(lv.base)) : C("—", "dash"), lv.vsBase != null ? C(pct(lv.vsBase)) : C("—", "dash")];
  return [
    r.list === "avoid" ? (lv.trigger != null ? C(px(lv.trigger), "key") : C("—", "dash")) : null,
    null,
    lv.base != null ? C(px(lv.base)) : C("—", "dash"),
    lv.vsBase != null ? C(big(lv.vsBase)) : C("—", "dash"),
  ];
}

/**
 * Chart levels for a row: entry cobalt (solid), target green, stop red, base
 * neutral. The stop is drawn for every name -- the technical stop under the
 * price -- so the structure reads the same whatever list a name is on.
 */
function chartLevels(r) {
  const lv = r.lv;
  const p = lv.price;
  const ok = (v) => num(v) != null && p && v / p > 0.45 && v / p < 2.2;
  const stop = num(lv.stop) ?? num(lv.techStop);
  const L = [];
  let zone = null;
  if (r.list === "buy") {
    if (ok(lv.target)) L.push({ price: lv.target, title: "Target", color: LEVEL.target });
    if (ok(lv.buyUpTo)) L.push({ price: lv.buyUpTo, title: "Buy up to", color: LEVEL.entry, solid: true });
    if (ok(stop) && stop < p) L.push({ price: stop, title: "Stop", color: LEVEL.stop, below: true });
    if (ok(stop) && stop < p && ok(lv.buyUpTo) && lv.buyUpTo > stop) zone = [stop, lv.buyUpTo];
  } else if (r.list === "wait") {
    if (ok(lv.trigger)) L.push({ price: lv.trigger, title: "Trigger", color: LEVEL.entry, solid: true, below: lv.trigger < p });
    if (ok(stop) && stop < p && !(ok(lv.trigger) && Math.abs(lv.trigger - stop) / p < 0.02)) L.push({ price: stop, title: "Stop", color: LEVEL.stop, below: true });
  } else {
    if (r.list === "avoid" && ok(lv.trigger)) L.push({ price: lv.trigger, title: "Look below", color: LEVEL.entry, below: true });
    if (ok(lv.base)) L.push({ price: lv.base, title: "Base value", color: LEVEL.base });
    if (r.list === "sell" && ok(stop) && stop < p) L.push({ price: stop, title: "Stop", color: LEVEL.stop, below: true });
  }
  return { levels: L, zone };
}

function Ctx({ parts, className = "bb-ctx" }) {
  return <p className={className}>{parts.map(([t, b], i) => (b ? <b key={i}>{t}</b> : <span key={i}>{t}</span>))}</p>;
}

function Change({ chg }) {
  if (!chg) return null;
  const up = chg.abs >= 0;
  const sg = up ? "+" : MINUS;
  return <span className={`bb-chg ${up ? "up" : "down"}`}>{sg}{Math.abs(chg.abs).toFixed(2)} ({sg}{Math.abs(chg.pct * 100).toFixed(2)}%)</span>;
}

function TimeToggle({ tf, setTf, className }) {
  return (
    <div className={`bb-tf ${className || ""}`} role="group" aria-label="Chart range">
      {TF.map(([k]) => (
        <button key={k} type="button" className={tf === k ? "on" : ""} aria-pressed={tf === k} onClick={() => setTf(k)}>{k}</button>
      ))}
    </div>
  );
}

function stateNote(r) {
  const lv = r.lv;
  if (r.list === "buy") {
    if (r.view.source === "fresh") return `since the ${d0(r.view.date)} fresh look`;
    if (r.view.source === "sealed") return `sealed ${d0(r.view.date)}`;
    return r.note;
  }
  if (r.list === "wait") return lv.trigger != null ? `buy below ${px(lv.trigger)}` : r.note;
  if (r.list === "sell") return r.wasWord ? `PM ${r.nowWord} · engine ${r.wasWord}` : r.called ? `was a buy ${d0(r.called.date)}, now ${r.nowWord}` : `now ${r.nowWord}`;
  if (r.list === "avoid" && lv.trigger != null) return `worth a look below ${px(lv.trigger)}`;
  return r.note;
}

function trend(lv) {
  if (lv.ma200 == null || !lv.regime) return null;
  return `${lv.regime === "below_200d" ? "Below" : "Above"} 200d avg ($${px(lv.ma200)})`;
}

function ChartLegend({ levels, ma }) {
  return (
    <div className="bb-legend" aria-hidden="true">
      {levels.map((l) => <span key={l.title}><i style={{ background: l.color, opacity: l.solid ? 1 : 0.8 }} className={l.solid ? "" : "dash"} />{l.title}</span>)}
      {ma && <span><i style={{ background: MA_COLOR }} className="dot" />200d avg</span>}
    </div>
  );
}

function Levels({ r, minRR }) {
  const lv = r.lv;
  const c = r.contract;
  const on = c ? `${d0(c.date)} contract` : "";
  const items = [];
  const add = (k, small, v, cls) => items.push({ k, small, v, cls });
  if (r.list === "buy") {
    if (lv.buyUpTo != null) add("Buy up to", lv.buyUpToBasis === "called" ? "Price it was called a buy at; no contract yet" : `Highest price that still gives ${minRR} to 1`, px(lv.buyUpTo), "key");
    if (lv.stop != null) add("Stop", `${STOP_HOW[lv.stopMethod] || "Under the price"} · review level, not a sell`, px(lv.stop), "stop");
    else add("Stop", "No stop under the price could be set from the bars", "—", "faint");
    if (lv.target != null) add("Target", `Base-case value, ${on}`, px(lv.target));
    else if (lv.targetRough != null) add("Target", "Base-case value is outside the model's range, so no target is set", "—", "faint");
    else add("Target", "No base-case value on record", "—", "faint");
    if (lv.rr != null) add("Reward to risk", `At ${px(lv.price)}`, `${lv.rr.toFixed(1)} : 1`);
  } else if (r.list === "wait") {
    add("Trigger", `Buy below this, ${on || "watch level"}`, px(lv.trigger), "key");
    {
      const tt = toTrigger(lv);
      add("To trigger", lv.away != null && lv.away < 0 ? `Fall needed from ${px(lv.price)}` : `Price ${px(lv.price)}`, tt.v, tt.cls);
    }
    if (lv.base != null) add("Base value", `Base case, ${on}`, px(lv.base));
  } else if (r.list === "sell") {
    if (r.wasWord) {
      add("Called", `Engine view${r.view.date ? `, ${d0(r.view.date)}` : ""}`, cap(r.wasWord));
      add("Now", "PM desk call · forward-tracked", cap(r.nowWord));
    } else {
      add("Called", r.called ? `${r.called.source === "sealed" ? "Sealed" : "Fresh look"}, ${d0(r.called.date)}` : "Earlier view", "Buy");
      add("Now", `${r.view.source === "fresh" ? "Fresh look" : "Latest view"}, ${d0(r.view.date)}`, cap(r.nowWord));
    }
    if (lv.base != null) add("Base value", c ? `Base case, ${on}` : "Base case", px(lv.base));
    if (lv.vsBase != null) add("vs base", `From ${px(lv.price)}`, pct(lv.vsBase));
  } else {
    if (lv.trigger != null) add("Look below", "Worth a fresh look under this price", px(lv.trigger), "key");
    if (lv.base != null) add("Base value", c ? `Base case, ${on}` : "Base case", px(lv.base));
    if (lv.vsBase != null) add("vs base", `From ${px(lv.price)}`, pct(lv.vsBase));
  }
  if (!items.length) return null;
  return (
    <section className="bb-sec">
      <h4>Levels</h4>
      <dl className="bb-kv">
        {items.map((it) => (
          <div key={it.k}><dt>{it.k}<small>{it.small}</small></dt><dd className={it.cls || ""}>{it.v}</dd></div>
        ))}
      </dl>
    </section>
  );
}

function CopyHash({ hash }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="bb-textbtn" onClick={() => {
      navigator.clipboard?.writeText(hash).then(() => { setDone(true); setTimeout(() => setDone(false), 1600); }).catch(() => {});
    }}>{done ? "Copied" : "Copy"}</button>
  );
}

/**
 * Up to three cited, expiring catalysts (data/context.json via lib/marketview.js).
 * Filtered against the reader's clock after mount, so an expired bullet
 * disappears without a rebuild and the server HTML never disagrees with the
 * first client render. Context, never the call.
 */
function Catalysts({ r, note }) {
  const [now, setNow] = useState(null);
  useEffect(() => { setNow(Date.now()); }, [r.t]);
  const items = now == null ? [] : catalystsFor({ catalysts: { [r.t]: r.catalysts } }, r.t, now);
  return (
    <section className="bb-sec" data-testid="catalysts">
      <h4>Catalysts</h4>
      {items.length ? (
        <>
          <ul className="bb-cats">
            {items.map((c, i) => (
              <li key={i}>
                <span>{c.text}</span>
                <small>
                  {c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer">{c.source}</a> : c.source}
                  {c.date ? ` · ${d0(c.date)}` : ""}
                </small>
              </li>
            ))}
          </ul>
          <p className="bb-fine">{note || "Filtered by AI from FT / Yahoo / SEC / Kalshi. Context only: not part of the call."}</p>
        </>
      ) : (
        <p className="bb-quiet">No live catalysts for {r.t}. Upcoming macro events are in <a href="#news-macro" className="bb-link">News &amp; Macro</a>.</p>
      )}
    </section>
  );
}

function PmCall({ r, g }) {
  const b = r.brief;
  if (b && (b.call || b.summary)) {
    return (
      <section className="bb-sec" data-testid="pm-call">
        <h4>PM desk call <span className="bb-tag" title="An AI desk view, graded going forward. Not part of the sealed record.">Desk view · forward-tracked</span></h4>
        <div className="bb-pm">
          {b.call && <b className={`bb-pm-call c-${b.call.toLowerCase()}`}>{b.call}</b>}
          {b.conviction != null && <span className="muted">conviction {b.conviction}/100</span>}
          {b.updatedAt && <span className="muted">· {d0(b.updatedAt)}</span>}
        </div>
        {b.summary && <p>{b.summary}</p>}
        <p className="bb-fine">Call of record: <b className={`t-${g.tone}`}>{g.label}</b> ({r.why})</p>
      </section>
    );
  }
  return (
    <section className="bb-sec" data-testid="pm-call">
      <h4>The call</h4>
      <div className="bb-pm"><b className={`t-${g.tone}`}>{g.label}</b>{r.view.conviction != null && <span className="muted">conviction {r.view.conviction}/100</span>}</div>
      <p>{r.why}{r.flag && <span className="muted"> {cap(r.flag)}.</span>}</p>
      {r.outsideRange && r.rangeNote && <p className="bb-warn">{r.rangeNote}</p>}
    </section>
  );
}

function Papers({ r }) {
  const p = r.brief?.papers;
  const a = r.audit;
  if (p && (p.headline || p.bullets.length)) {
    return (
      <section className="bb-sec" data-testid="papers">
        <h4>Papers &amp; filings</h4>
        {p.headline && <p className="bb-lead">{p.headline}</p>}
        {p.bullets.length > 0 && <ul className="bb-bul">{p.bullets.map((x, i) => <li key={i}>{x}</li>)}</ul>}
        {p.risks.length > 0 && <><h5>Risks</h5><ul className="bb-bul risk">{p.risks.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
        {p.filings.length > 0 && <p className="bb-fine">From {p.filings.join(" · ")}</p>}
      </section>
    );
  }
  return (
    <section className="bb-sec" data-testid="papers">
      <h4>Papers &amp; filings</h4>
      {a ? (
        <dl className="bb-kv flat">
          {a.required != null && <div><dt>Coverage</dt><dd>{a.present} of {a.required} required facts</dd></div>}
          {a.newest && <div><dt>Newest evidence</dt><dd>{dY(a.newest)}{a.ageDays != null && <span className="muted"> · {a.ageDays} days old when sealed</span>}</dd></div>}
          {a.claims != null && <div><dt>Claims checked</dt><dd>{a.claims}{a.unsupported ? <span className="muted"> · {a.unsupported} unsupported</span> : <span className="muted"> · all supported</span>}</dd></div>}
          <div><dt>Known gaps</dt><dd>{a.critical} critical · {a.important} important</dd></div>
        </dl>
      ) : <p className="bb-quiet">No sealed evidence audit for {r.t} yet.</p>}
      <p className="bb-fine">The Papers desk&apos;s written filing brief appears here once it publishes for {r.t}.</p>
    </section>
  );
}

function Technical({ r }) {
  const lv = r.lv;
  const tl = trend(lv);
  const stop = num(lv.stop) ?? num(lv.techStop);
  const method = lv.stopMethod || lv.techStopMethod;
  const rows = [];
  if (tl) rows.push(["Trend regime", lv.regime === "below_200d" ? "Price under its 200-day average: downtrend" : "Price over its 200-day average: uptrend", tl, lv.regime === "below_200d" ? "neg" : "pos"]);
  if (lv.ma50 != null) rows.push(["50-day average", lv.price != null ? `${pct((lv.price - lv.ma50) / lv.ma50)} from price` : "", px(lv.ma50)]);
  if (stop != null) rows.push(["Stop", `${STOP_HOW[method] || "Under the price"}, ${pct((stop - lv.price) / lv.price)}`, px(stop), "stop"]);
  if (lv.support != null) rows.push(["Support", "Swing low the stop sits under", px(lv.support)]);
  if (lv.resistance != null) rows.push(["Resistance", "Nearest swing high above the price", px(lv.resistance)]);
  if (lv.atr14 != null) rows.push(["ATR (14 days)", lv.price ? `${((lv.atr14 / lv.price) * 100).toFixed(1)}% of price, a normal day's range` : "", px(lv.atr14)]);
  if (lv.low52 != null && lv.high52 != null) rows.push(["52-week range", lv.price ? `Price is ${Math.round(((lv.price - lv.low52) / (lv.high52 - lv.low52 || 1)) * 100)}% of the way up` : "", `${px(lv.low52)} – ${px(lv.high52)}`]);
  return (
    <section className="bb-sec" data-testid="technical">
      <h4>Technical structure</h4>
      {rows.length ? (
        <dl className="bb-kv">
          {rows.map(([k, small, v, cls]) => <div key={k}><dt>{k}<small>{small}</small></dt><dd className={cls || ""}>{v}</dd></div>)}
        </dl>
      ) : <p className="bb-quiet">No daily bars for {r.t} in this build.</p>}
    </section>
  );
}

function Position({ r }) {
  const p = r.position;
  if (!p) return null;
  return (
    <section className="bb-sec">
      <h4>In the paper book</h4>
      <dl className="bb-kv flat">
        {p.shares != null && <div><dt>Shares</dt><dd>{p.shares.toLocaleString("en-US")} at {px(p.entry)}</dd></div>}
        {p.weight != null && <div><dt>Weight</dt><dd>{p.weight.toFixed(1)}% of NAV</dd></div>}
        {p.pnlPct != null && <div><dt>Unrealised</dt><dd className={p.pnlPct >= 0 ? "pos" : "neg"}>{pp(p.pnlPct)}{p.pnl != null ? <span className="muted"> · {usd(p.pnl)}</span> : null}</dd></div>}
        {p.stop != null && <div><dt>Book stop</dt><dd className="stop">{px(p.stop)}</dd></div>}
        {p.opened && <div><dt>Opened</dt><dd>{dY(p.opened)}</dd></div>}
      </dl>
    </section>
  );
}

function Contract({ r }) {
  const c = r.contract;
  return (
    <section className="bb-sec">
      <h4>Sealed contract</h4>
      {c ? (
        <>
          <dl className="bb-kv flat">
            <div><dt>Contract</dt><dd className="mono">{c.id}</dd></div>
            <div><dt>Sealed</dt><dd>{dY(c.date)} <span className="muted">· {c.verdict?.toLowerCase().replace("_", " ")} at {px(c.entry)}</span></dd></div>
            {r.look && <div><dt>Fresh look</dt><dd>{dY(r.look.date)} <span className="muted">· {r.look.verdict?.toLowerCase().replace("_", " ")} at {px(r.look.price)}</span></dd></div>}
            {c.sizePct != null && <div><dt>Suggested size</dt><dd>{c.sizePct.toFixed(1)}% of portfolio</dd></div>}
            {c.horizonDays != null && <div><dt>Horizon</dt><dd>{c.horizonDays % 365 === 0 ? `${(c.horizonDays / 365) * 12} months` : `${c.horizonDays} days`}</dd></div>}
            <div><dt>Integrity</dt><dd className={c.verified ? "ok" : "warn"} title={c.integrity || ""}>{c.verified ? "✓ Hash verified" : c.integrity || "Not checked"}</dd></div>
          </dl>
          {c.hash.length > 0 && (
            <div className="bb-hash">
              <div><span className="muted">sha256</span><br />
                {c.hash.slice(0, 4).join(" ")}<br />{c.hash.slice(4).join(" ")}</div>
              <CopyHash hash={c.hashFull} />
            </div>
          )}
          {c.stopBasis && <p className="bb-fine">Exits: {c.stopBasis}</p>}
        </>
      ) : (
        <p>No sealed contract yet: this call is {r.look ? `a fresh look from ${d0(r.look.date)}` : "an opinion"}, not on the record.</p>
      )}
    </section>
  );
}

function FragmentRow({ s }) {
  return (
    <>
      <span>{cap(s.name)}</span>
      <span className="r">{s.p != null ? `${Math.round(s.p * 100)}%` : "—"}</span>
      <span className="r">{px(s.value)}</span>
      <span className="r muted">{big(s.vs)}</span>
    </>
  );
}

/** The desk breakdown, shared by the desktop pane and the phone sheet. */
function DeskSections({ r, g, minRR, note }) {
  const c = r.contract;
  return (
    <>
      <PmCall r={r} g={g} />
      <Levels r={r} minRR={minRR} />
      <Technical r={r} />
      <Papers r={r} />
      <Catalysts r={r} note={note} />
      <Position r={r} />
      {c?.rules?.length > 0 && (
        <section className="bb-sec">
          <h4>What would change the call</h4>
          <ul className="bb-rules">
            {c.rules.map((x, i) => (
              <li key={i} title={x.full}>
                <span>{x.text}<small>{x.threshold}</small></span>
                <time>{x.by ? dY(x.by) : ""}</time>
              </li>
            ))}
          </ul>
        </section>
      )}
      {c?.scenarios?.length > 0 && (
        <section className="bb-sec">
          <h4>Scenarios</h4>
          <div className="bb-scen">
            <span className="h">Case</span><span className="h r">Chance</span><span className="h r">Value</span><span className="h r">vs today</span>
            {c.scenarios.map((s) => <FragmentRow key={s.name} s={s} />)}
          </div>
          {r.outsideRange && (
            <p className="bb-fine">As sealed. These values sit outside the model&apos;s range, so read them as rough guesses, not targets.</p>
          )}
        </section>
      )}
      <Contract r={r} />
      <div className="bb-sh-foot">
        <Link href={`/co/${r.t}`} className="bb-link">Open full research ↗</Link>
        <Link href="/record" className="bb-textlink">Record</Link>
      </div>
    </>
  );
}

function Row({ r, sel, onPick, onStep, g }) {
  const c = cells(r);
  const pm = r.brief?.call ? `PM ${r.brief.call}${r.brief.summary ? `: ${r.brief.summary}` : ""}` : null;
  return (
    <div role="button" tabIndex={0} className={`bb-row${sel ? " sel" : ""}`} data-t={r.t} aria-pressed={sel}
         onClick={() => onPick(r.t)}
         onKeyDown={(e) => {
           if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(r.t); }
           else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); onStep(r.t, e.key === "ArrowDown" ? 1 : -1); }
         }}>
      <span className="tk">{r.t}</span>
      <span className="nm">{r.name}</span>
      <span className="r p">{px(r.price)}</span>
      {c.map((x, i) => (x ? <span key={i} className={`r c d${i} ${x.cls}`}>{x.v}</span> : <span key={i} className={`r c d${i}`} />))}
      {g.m.map((i, j) => (i == null || !c[i] ? <span key={`m${j}`} className="r mc" /> : <span key={`m${j}`} className={`r mc ${c[i].cls}`}>{c[i].v}</span>))}
      <span className={`note${pm ? " pm" : ""}`} title={pm || r.note}>{pm || r.note}</span>
    </div>
  );
}

function Group({ k, rows, selT, onPick, onStep }) {
  const g = GROUPS[k];
  const [all, setAll] = useState(false);
  if (!rows.length && g.fold) return null;
  const folded = g.fold && !all && !rows.some((r) => r.t === selT);
  return (
    <div className={`bb-grp g-${k}`} id={k}>
      <div className="bb-gh">
        <span className={`g t-${g.tone}`}>{g.label}<i>{rows.length}</i></span>
        <span className="r p">{folded ? "" : "Price"}</span>
        {g.cols.map((c, i) => <span key={i} className={`r c d${i}`}>{folded ? "" : c}</span>)}
        {g.m.map((i, j) => <span key={`m${j}`} className="r mc">{folded || i == null ? "" : g.cols[i]}</span>)}
        <span className="rule">{g.rule}</span>
      </div>
      {folded ? (
        <div className="bb-fold">
          <span className="lst">{rows.slice(0, 6).map((r) => r.t).join(", ")}{rows.length > 6 && <span className="muted"> and {rows.length - 6} more</span>}</span>
          <button type="button" className="bb-textbtn" onClick={() => setAll(true)}>Show all {rows.length}</button>
        </div>
      ) : rows.length ? (
        <>
          {rows.map((r) => <Row key={r.t} r={r} g={g} sel={selT === r.t} onPick={onPick} onStep={onStep} />)}
          {g.fold && <div className="bb-fold end"><span /><button type="button" className="bb-textbtn" onClick={() => setAll(false)}>Show fewer</button></div>}
        </>
      ) : (
        <p className="bb-empty">{k === "buy" ? "Nothing to buy now: no name has a current buy view under its value." : k === "wait" ? "Nothing has a price worth waiting for." : "Nothing we said to buy has turned against us."}</p>
      )}
    </div>
  );
}

/** The paper hedge fund book strip: NAV, return vs SPY, cash, positions. */
function BookStrip({ book, onPick, selT }) {
  const stats = book ? [
    ["NAV", usd(book.nav), book.startingNav != null ? `from ${usd(book.startingNav)}` : ""],
    ["Return", pp(book.totalReturn), book.totalReturn != null ? (book.totalReturn >= 0 ? "pos" : "neg") : ""],
    ["vs SPY", book.alpha != null ? pp(book.alpha) : "—", book.spyReturn != null ? `SPY ${pp(book.spyReturn)}` : ""],
    ["Cash", usd(book.cash), book.cashPct != null ? `${book.cashPct.toFixed(1)}% of NAV` : ""],
    ["Positions", String(book.positions.length), book.closed ? `${book.closed} closed` : "open"],
  ] : [["NAV", "—", ""], ["Return", "—", ""], ["vs SPY", "—", ""], ["Cash", "—", ""], ["Positions", "—", ""]];
  return (
    <section className="bb-book" id="book" aria-label="Paper hedge fund book" data-testid="book">
      <div className="bb-book-head">
        <h2>Paper hedge fund book</h2>
        <span className="muted">{book?.asOf ? `as of ${d0(book.asOf)}, ${book.asOf.slice(11, 16)} UTC` : "paper money · not yet opened"}</span>
      </div>
      <div className={`bb-stats${book ? "" : " empty"}`}>
        {stats.map(([k, v, sub]) => (
          <div key={k}>
            <span className="k">{k}</span>
            <span className={`v ${k === "Return" || k === "vs SPY" ? (v.startsWith("+") ? "pos" : v.startsWith(MINUS) ? "neg" : "") : ""}`}>{v}</span>
            <span className="s">{sub === "pos" || sub === "neg" ? "since inception" : sub}</span>
          </div>
        ))}
      </div>
      {book && book.positions.length > 0 && (
        <div className="bb-pos">
          {book.positions.slice(0, 8).map((p) => (
            <button key={p.t} type="button" className={`bb-chip${selT === p.t ? " on" : ""}`} onClick={() => onPick(p.t)} title={p.company || p.t}>
              <b>{p.t}</b>
              {p.weight != null && <span>{p.weight.toFixed(1)}%</span>}
              {p.pnlPct != null && <span className={p.pnlPct >= 0 ? "pos" : "neg"}>{pp(p.pnlPct, 1)}</span>}
            </button>
          ))}
        </div>
      )}
      {!book && (
        <p className="bb-quiet">No paper book yet. It opens when the book desk publishes its first positions; until then the lists below are the call of record.</p>
      )}
    </section>
  );
}

/**
 * The next scheduled macro event, loud enough to notice, in the hero. Picked
 * by lib/macro.js nextMacroEvent: never one already released. The first render
 * (server and hydration) judges "upcoming" against the data's own build time
 * so the HTML agrees; after mount it re-checks against the reader's clock
 * every few minutes. Nothing scheduled: a neutral card, not a stale event.
 */
function NextEvent({ desk, macro }) {
  const built = Date.parse(desk?.generatedAt || macro?.built_at || "");
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 5 * 60_000);
    return () => clearInterval(id);
  }, []);
  const ref = now ?? (Number.isNaN(built) ? null : built);
  const e = ref == null ? null : nextMacroEvent(desk?.predictions, macro, ref);
  if (!e) {
    return (
      <a href="#news-macro" className="bb-next" data-testid="next-event">
        <span className="lbl">Next macro event</span>
        <b>No major US release scheduled</b>
        <span className="muted">Calendar is clear for now</span>
        <span className="go">News &amp; Macro ↓</span>
      </a>
    );
  }
  return (
    <a href="#news-macro" className="bb-next" data-testid="next-event">
      <span className="lbl">Next macro event</span>
      <b>{e.event}</b>
      <span>{eventWhen(e.at)}</span>
      <Countdown at={e.at} className="cd" />
      {e.consensus && <span className="muted">consensus {e.consensus}</span>}
      {e.fund && <span className="fund">our call {e.fund}</span>}
      <span className="go">News &amp; Macro ↓</span>
    </a>
  );
}

export default function Today({ data }) {
  const narrow = useMedia("(max-width: 1023px)");
  const phone = useMedia("(max-width: 760px)");
  const all = useMemo(() => ORDER.flatMap((k) => data.groups[k]), [data]);
  const first = data.groups.buy[0] || data.groups.wait[0] || all[0] || null;
  const [selT, setSelT] = useState(first?.t || null);
  const [open, setOpen] = useState(false);
  const [tfPick, setTf] = useState(null);
  const [flash, setFlash] = useState(0);
  const tf = tfPick || (phone ? "3M" : "6M");
  const sel = all.find((r) => r.t === selT) || first;
  const g = sel ? GROUPS[sel.list] : null;
  const peers = sel ? data.groups[sel.list] : [];
  const pos = sel ? peers.findIndex((r) => r.t === sel.t) : -1;
  const listRef = useRef(null);

  const pick = useCallback((t) => {
    if (!all.some((r) => r.t === t)) return;
    setSelT(t);
    setFlash((n) => n + 1);
    if (narrow) setOpen(true);
  }, [all, narrow]);
  const step = useCallback((d) => {
    if (pos < 0 || !peers.length) return;
    setSelT(peers[(pos + d + peers.length) % peers.length].t);
    setFlash((n) => n + 1);
  }, [pos, peers]);
  const stepFrom = useCallback((t, d) => {
    const r = all.find((x) => x.t === t);
    if (!r) return;
    const grp = data.groups[r.list];
    const i = grp.findIndex((x) => x.t === t);
    const next = grp[(i + d + grp.length) % grp.length];
    setSelT(next.t);
    setFlash((n) => n + 1);
    requestAnimationFrame(() => listRef.current?.querySelector(`.bb-row[data-t="${next.t}"]`)?.focus());
  }, [all, data.groups]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (e.target?.closest?.("input,textarea,select,.bb-row")) return;
        e.preventDefault();
        step(e.key === "ArrowDown" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, step]);

  useEffect(() => { if (!narrow) setOpen(false); }, [narrow]);

  useEffect(() => {
    if (!(open && narrow)) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open, narrow]);

  const c = data.counts;
  const head = [
    c.buy ? `${c.buy} to buy` : "Nothing to buy",
    `${c.wait} to watch`,
    `${c.sell} to close`,
  ].join(", ");
  const f = data.freshness || {};
  const built = data.builtAt ? `${d0(data.builtAt)}, ${data.builtAt.slice(11, 16)} UTC` : null;
  const { levels, zone } = sel ? chartLevels(sel) : { levels: [], zone: null };
  const show = TF.find(([k]) => k === tf)?.[1] || 126;
  const rec = data.record;
  const ma = !!sel?.lv?.ma200;

  const sheet = open && narrow && sel ? (
    <>
      <div className="bb-sh-bar">
        <span>{g.label} · {pos + 1} of {peers.length}</span>
        <span className="sp" />
        <button type="button" className="bb-icon" aria-label="Previous" onClick={() => step(-1)}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3.5 10.5L8 6l4.5 4.5" /></svg>
        </button>
        <button type="button" className="bb-icon" aria-label="Next" onClick={() => step(1)}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3.5 5.5L8 10l4.5-4.5" /></svg>
        </button>
        <button type="button" className="bb-icon close" aria-label="Close details" onClick={() => setOpen(false)}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 4l8 8M12 4l-8 8" /></svg>
        </button>
      </div>
      <div className="bb-sh-head">
        <h2 className="bb-sh-t">{sel.t}</h2>
        <div className="bb-sh-nm">{sel.name}{sel.sector ? ` · ${sel.sector}` : ""}</div>
        <div className="bb-state"><b className={`t-${g.tone}`}>{g.label}</b><span>{stateNote(sel)}</span></div>
      </div>
      {sel.hasBars && (
        <div className="bb-sh-quote">
          <div className="bb-px-row"><span className="bb-px">{px(sel.price)}</span><Change chg={sel.chg} /><span className="bb-chg muted">{d0(sel.priceDate)}</span></div>
          <LevelChart ticker={sel.t} levels={levels} zone={zone} show={show} height={230} axisW={54} ma={ma ? 200 : 0} />
          <ChartLegend levels={levels} ma={ma} />
          <TimeToggle tf={tf} setTf={setTf} className="spread" />
          <Ctx parts={sel.ctx} />
        </div>
      )}
      <DeskSections r={sel} g={g} minRR={data.minRR} note={data.contextNote} />
    </>
  ) : null;

  return (
    <div className="bb-term">
      <main className="bb-main">
        <div className="bb-wrap">
          <section className="bb-hero">
            <div className="bb-hero-l">
              <p className="bb-eyebrow">{longDate(data.asOf)} · {d0(f.pricedOn)} close</p>
              <h1 className="bb-headline">{head}</h1>
              <p className="bb-sub">
                {c.avoid} to avoid and {c.unclear} with no clear call. {data.listSource === "pm" ? "Each list follows the PM desk's latest call on a name;" : "Each list follows the latest view on a name;"}{" "}
                levels come from sealed contracts and the daily bars{built ? `, rebuilt ${built}` : ""}.
              </p>
              {f.stale && (
                <p className="bb-warn" role="status">
                  Views are getting old: no fresh look has succeeded since {f.newestFreshLook ? d0(f.newestFreshLook) : "the start"}
                  {f.freshLookAgeDays != null ? ` (${f.freshLookAgeDays} days)` : ""}. Prices are current; opinions are not.
                </p>
              )}
            </div>
            <NextEvent desk={data.desk} macro={data.macro} />
          </section>

          <div className="bb-work">
            <div className="bb-left">
              <BookStrip book={data.book} onPick={pick} selT={sel?.t} />

              {narrow && sel && (
                <section className="bb-quote" aria-label={`${sel.t} chart`}>
                  <div className="bb-quote-top">
                    <span className="tk">{sel.t}</span>
                    <span className="nm">{sel.name} · Daily</span>
                    {!phone && <TimeToggle tf={tf} setTf={setTf} />}
                  </div>
                  <div className="bb-px-row">
                    <span className="bb-px">{px(sel.price)}</span>
                    <Change chg={sel.chg} />
                    <span className="bb-chg muted">{d0(sel.priceDate)}</span>
                  </div>
                  {sel.hasBars
                    ? <LevelChart ticker={sel.t} levels={levels} zone={zone} show={show} height={phone ? 260 : 300} axisW={phone ? 54 : 66} ma={ma ? 200 : 0} />
                    : <p className="bb-empty">No daily bars for {sel.t} in this build.</p>}
                  <ChartLegend levels={levels} ma={ma} />
                  {phone && <TimeToggle tf={tf} setTf={setTf} className="spread" />}
                  <Ctx parts={sel.ctx} />
                </section>
              )}

              <section className="bb-list" id="lists" aria-label="Today's lists" ref={listRef}>
                {data.pmDesk && (
                  <p className="bb-pmnote">{data.pmDesk.drives
                    ? <>Lists follow the PM desk&apos;s calls from {data.pmDesk.generatedAt ? d0(data.pmDesk.generatedAt) : "the latest run"} · forward-tracked and graded as results come in; the sealed record is unchanged.</>
                    : <>PM desk notes from {data.pmDesk.generatedAt ? d0(data.pmDesk.generatedAt) : "the latest run"} shown per row · desk view, forward-tracked; the list is the call of record.</>}</p>
                )}
                {ORDER.map((k) => (
                  <Group key={k} k={k} rows={data.groups[k]} selT={narrow ? (open ? sel?.t : null) : sel?.t} onPick={pick} onStep={stepFrom} />
                ))}
              </section>

              {rec && rec.calls > 0 && (
                <p className="bb-record">
                  <span className="muted">Record</span>
                  <span>{rec.calls} calls sealed since {d0(rec.started)} · {rec.right} of {rec.judged} graded checks right
                    {rec.hitRate != null ? ` (${Math.round(rec.hitRate * 100)}%)` : ""}
                    {rec.chance != null ? `; chance alone would score ${(rec.chance * 100).toFixed(1)}%` : ""}.</span>
                  <Link href="/record" className="bb-link">Every call →</Link>
                </p>
              )}

              {/* Inside the left pane on purpose: the sticky desk stays beside it, so a
                  ticker tag in the news switches the chart in view too. */}
              <NewsMacro desk={data.desk} onPick={pick} known={all.map((r) => r.t)} />
            </div>

            {!narrow && sel && (
              <aside className="bb-desk" aria-label={`${sel.t} desk`} data-testid="desk" data-t={sel.t}>
                <div className="bb-desk-top" key={`${sel.t}-${flash}`}>
                  <div className="bb-desk-bar">
                    <span className="tk">{sel.t}</span>
                    <span className="nm">{sel.name}{sel.sector ? ` · ${sel.sector}` : ""}</span>
                    <span className="sp" />
                    <span className="pos">{g.label} · {pos + 1} of {peers.length}</span>
                    <button type="button" className="bb-icon" aria-label="Previous in group" onClick={() => step(-1)}>
                      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3.5 10.5L8 6l4.5 4.5" /></svg>
                    </button>
                    <button type="button" className="bb-icon" aria-label="Next in group" onClick={() => step(1)}>
                      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3.5 5.5L8 10l4.5-4.5" /></svg>
                    </button>
                  </div>
                  <div className="bb-px-row">
                    <span className="bb-px">{px(sel.price)}</span>
                    <Change chg={sel.chg} />
                    <span className="bb-chg muted">{d0(sel.priceDate)}</span>
                    <span className={`bb-state-chip t-${g.tone}`}>{g.label}</span>
                    {trend(sel.lv) && <span className={`bb-regime ${sel.lv.regime === "below_200d" ? "neg" : "pos"}`}>{trend(sel.lv)}</span>}
                    <TimeToggle tf={tf} setTf={setTf} />
                  </div>
                  {sel.hasBars
                    ? <LevelChart ticker={sel.t} levels={levels} zone={zone} show={show} height={290} axisW={64} ma={ma ? 200 : 0} />
                    : <p className="bb-empty">No daily bars for {sel.t} in this build.</p>}
                  <ChartLegend levels={levels} ma={ma} />
                  <Ctx parts={sel.ctx} />
                </div>
                <div className="bb-desk-body">
                  <DeskSections r={sel} g={g} minRR={data.minRR} note={data.contextNote} />
                </div>
              </aside>
            )}
          </div>

          <p className="bb-foot">
            Not investment advice. Stops always sit under the price: the nearest swing low less half an ATR (2.5 ATR under the
            price when there is none). They are review levels, not automatic sells: the engine exits on thesis breaks. The 200-day
            average is the trend regime, never a stop. Buy up to is the highest price that still gives {data.minRR} to 1 between
            stop and target. Desk views (PM, papers, macro predictions) are forward-tracked: graded as results come in, not yet a proven record.{" "}
            <Link href="/guide#lists">How the lists are decided</Link> · <Link href="/more">More</Link>. Charts: TradingView Lightweight Charts.
          </p>
        </div>
      </main>

      {narrow && open && sel && (
        <>
          <div className="bb-scrim" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="bb-bsheet" role="dialog" aria-modal="true" aria-label={`${sel.t} details`}>
            <button type="button" className="bb-grab" aria-label="Close details" onClick={() => setOpen(false)} />
            {sheet}
          </div>
        </>
      )}
    </div>
  );
}
