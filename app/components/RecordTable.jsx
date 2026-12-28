"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

// Every sealed call, sortable. Click a header to sort by it; click again to
// flip. The sealed verdict is the historical fact and never changes; "now"
// is what the Today page says about the name today.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const nice = (iso, year) => {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}${String(y) === String(year) ? "" : `, ${y}`}`;
};
const money = (v) => (v == null ? "—"
  : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pct = (v) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(1)}%`);
// Percentage points, for a difference of two returns.
const ppt = (v) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(1)}`);

function Range({ r }) {
  if (!r.outsideRange) return null;
  return <span className="range-badge" title={r.rangeNote || undefined}>Outside model range</span>;
}

const VERDICT = { BUY: "Buy", WAIT: "Wait", AVOID: "Avoid", NO_ACTION: "No action" };
const VTONE = { BUY: "green", WAIT: "amber", AVOID: "red", NO_ACTION: "dim" };
const NOW = { buy: "Buy now", wait: "Wait", sell: "Sell / exit", avoid: "Avoid", unclear: "No clear call" };
const NTONE = { buy: "green", wait: "amber", sell: "red", avoid: "red", unclear: "dim" };

// Did the price go the way the call wanted? Only buy and avoid make a claim.
function moveTone(verdict, move) {
  if (move == null || verdict === "WAIT") return "";
  if (verdict === "BUY") return move > 0 ? "good" : "bad";
  if (verdict === "AVOID") return move < 0 ? "good" : "bad";
  return "";
}

function Graded({ r }) {
  if (!r.marks.length) return <span className="faint">not yet</span>;
  if (r.verdict === "WAIT") return <span className="faint">{r.marks.length} measured, not judged</span>;
  return (
    <span className="marks">
      {r.marks.map((m) => (
        <span key={m.window} className={`mark ${m.verdict === "right" ? "good" : m.verdict === "wrong" ? "bad" : ""}`}
              title={`${m.window} days: stock ${pct(m.subject)}, S&P ${pct(m.market)}`}>
          {m.window}d {m.verdict === "right" ? "✓" : m.verdict === "wrong" ? "✗" : "·"}
          <span className="mark-detail"> (stock {pct(m.subject)}, S&amp;P {pct(m.market)})</span>
        </span>
      ))}
    </span>
  );
}

const COLUMNS = [
  { key: "ticker", label: "Company", get: (r) => r.ticker, left: true },
  { key: "date", label: "Called", get: (r) => r.date },
  { key: "verdict", label: "Call", get: (r) => r.verdict },
  { key: "priceThen", label: "Price then", get: (r) => r.priceThen },
  { key: "priceNow", label: "Price now", get: (r) => r.priceNow },
  { key: "move", label: "Move", get: (r) => r.move },
  { key: "vsSpySince", label: "vs S&P", get: (r) => r.vsSpySince },
  { key: "vsSectorSince", label: "vs sector", get: (r) => r.vsSectorSince },
  { key: "right", label: "Graded", get: (r) => (r.right - r.wrong) * 100 + r.marks.length },
  { key: "listNow", label: "Now", get: (r) => r.listNow },
];

export default function RecordTable({ rows, year }) {
  const [sort, setSort] = useState({ key: "date", dir: -1 });
  const [filter, setFilter] = useState("ALL");
  const sorted = useMemo(() => {
    const col = COLUMNS.find((c) => c.key === sort.key) || COLUMNS[1];
    return rows.filter((r) => filter === "ALL" || r.verdict === filter).sort((a, b) => {
      const x = col.get(a), y = col.get(b);
      if (x == null && y == null) return a.ticker.localeCompare(b.ticker);
      if (x == null) return 1; // blanks last, whichever way
      if (y == null) return -1;
      const c = typeof x === "number" ? x - y : String(x).localeCompare(String(y));
      return c * sort.dir || a.ticker.localeCompare(b.ticker);
    });
  }, [rows, sort, filter]);

  const click = (key) =>
    setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: key === "ticker" ? 1 : -1 }));

  const counts = (v) => (v === "ALL" ? rows.length : rows.filter((r) => r.verdict === v).length);
  const FILTERS = [["ALL", "All"], ["BUY", "Buy"], ["WAIT", "Wait"], ["AVOID", "Avoid"]];

  return (
    <>
    <div className="rec-controls">
      <div className="rec-chips" role="group" aria-label="Show calls">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" className={`rec-chip${filter === k ? " on" : ""}`}
                  aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label} <span className="mono">{counts(k)}</span>
          </button>
        ))}
      </div>
      <div className="rec-sort">
        <label htmlFor="rec-sort-by">Sort by</label>
        <select id="rec-sort-by" value={sort.key} onChange={(e) => {
          const key = e.target.value;
          setSort({ key, dir: key === "ticker" ? 1 : -1 });
        }}>
          {COLUMNS.map((c) => <option key={c.key} value={c.key}>{c.key === "date" ? "Date called" : c.label}</option>)}
        </select>
        <button type="button" className="rec-dir" onClick={() => setSort((s) => ({ ...s, dir: -s.dir }))}
                aria-label={sort.dir > 0 ? "Ascending, tap to flip" : "Descending, tap to flip"}>
          {sort.dir > 0 ? "▲ Low–high" : "▼ High–low"}
        </button>
      </div>
    </div>
    <ul className="rec-cards">
      {sorted.map((r) => (
        <li key={r.ticker} className={`rec-card rc-${VTONE[r.verdict] || "dim"}`}>
          <div className="rc-top">
            <Link href={`/co/${r.ticker}`} className="rc-id">
              <span className="mono rc-ticker">{r.ticker}</span>
              <span className="rc-name">{r.name}</span>
            </Link>
            <div className={`rc-move mono ${moveTone(r.verdict, r.move)}`}>
              {pct(r.move)}
              <span className="rc-move-label">since the call</span>
            </div>
          </div>
          <div className="rc-row">
            <span className={`pill pill-${VTONE[r.verdict] || "dim"}`}>Sealed: {VERDICT[r.verdict] || r.verdict}</span>
            <span className="rc-date">on {nice(r.date, year)}</span>
          </div>
          <dl className="rc-det">
            <div><dt>Price then</dt><dd className="mono">{money(r.priceThen)}</dd></div>
            <div><dt>Price now</dt><dd className="mono">{money(r.priceNow)}</dd></div>
            <div><dt>vs S&amp;P since</dt><dd className={`mono ${moveTone(r.verdict, r.vsSpySince)}`}>
              {ppt(r.vsSpySince)}{r.vsSpySince != null && <span className="faint small"> pts</span>}
            </dd></div>
            <div><dt>vs sector since</dt><dd className={`mono ${moveTone(r.verdict, r.vsSectorSince)}`}>
              {ppt(r.vsSectorSince)}{r.vsSectorSince != null && <span className="faint small"> pts{r.sectorSymbol ? ` · ${r.sectorSymbol}` : ""}</span>}
            </dd></div>
            <div className="rc-wide"><dt>Today&rsquo;s list</dt><dd className="rc-now">
              <span className={`pill pill-${NTONE[r.listNow] || "dim"}`}>{NOW[r.listNow] || "—"}</span>
              <Range r={r} />
              {r.changed && r.latestDate && <span className="faint small">view changed {nice(r.latestDate, year)}</span>}
            </dd></div>
            <div className="rc-wide"><dt>Graded</dt><dd><Graded r={r} /></dd></div>
          </dl>
        </li>
      ))}
    </ul>
    <div className="table-scroll rec-table">
      <table className="record">
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th key={c.key} className={c.left ? "left" : ""}
                  aria-sort={sort.key === c.key ? (sort.dir > 0 ? "ascending" : "descending") : "none"}>
                <button type="button" onClick={() => click(c.key)}>
                  {c.label}
                  <span className="sort-mark" aria-hidden="true">
                    {sort.key === c.key ? (sort.dir > 0 ? " ▲" : " ▼") : ""}
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.ticker}>
              <td className="left">
                <Link href={`/co/${r.ticker}`} className="rt-id">
                  <span className="mono rt-ticker">{r.ticker}</span>
                  <span className="rt-name">{r.name}</span>
                </Link>
              </td>
              <td className="mono">{nice(r.date, year)}</td>
              <td><span className={`pill pill-${VTONE[r.verdict] || "dim"}`}>{VERDICT[r.verdict] || r.verdict}</span></td>
              <td className="mono">{money(r.priceThen)}</td>
              <td className="mono">{money(r.priceNow)}</td>
              <td className={`mono ${moveTone(r.verdict, r.move)}`}>{pct(r.move)}</td>
              <td className={`mono ${moveTone(r.verdict, r.vsSpySince)}`}>{ppt(r.vsSpySince)}</td>
              <td className={`mono ${moveTone(r.verdict, r.vsSectorSince)}`}>
                {ppt(r.vsSectorSince)}
                {r.sectorSymbol && <span className="faint small"> {r.sectorSymbol}</span>}
              </td>
              <td><Graded r={r} /></td>
              <td>
                <span className={`pill pill-${NTONE[r.listNow] || "dim"}`}>{NOW[r.listNow] || "—"}</span>
                {r.outsideRange && <div><Range r={r} /></div>}
                {r.changed && r.latestDate && (
                  <div className="faint small">view changed {nice(r.latestDate, year)}</div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}
