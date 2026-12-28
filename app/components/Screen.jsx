"use client";

/**
 * A screen over every listed company that files XBRL with the SEC.
 *
 * The design problem here is not the filtering, it is the honesty. A screen is
 * a machine for producing a short, confident list out of a long, messy one, and
 * every step of that is an opportunity to hide the mess rather than handle it.
 * Three rules, visible in the UI rather than buried in the export:
 *
 * 1. **What the filters removed is always on screen.** "1,842 of 4,844" is the
 *    number that tells you whether you are looking at a finding or at your own
 *    thresholds. A screen that shows only its survivors is a screen that will
 *    eventually convince you of something.
 *
 * 2. **Stale rows are labelled, not dropped.** 579 companies last tagged an
 *    annual figure before 2025. Silently excluding them turns the universe into
 *    "companies that still file on time", which is a different universe with a
 *    survivorship story of its own. They are hidden by default and one click
 *    from view, and the year is a column.
 *
 * 3. **The revenue tag is shown.** `Revenues` and `RevenueFromContractWith...`
 *    are different measures for a bank. The resolver picks one per filer and is
 *    right most of the time; showing which it picked is what lets a surprising
 *    row be checked instead of believed.
 *
 * Loaded from /screen.json rather than imported, so 2.7 MB of fundamentals stays
 * out of the bundle for everyone who never opens this page.
 */

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

// Columns, views, presets and formatters live in lib/screenColumns.js so the
// company page renders the same figures under the same labels with the same
// rounding. A number formatted two ways on two pages is two numbers.
import { PRESETS, VIEWS, money, pct, num } from "@/lib/screenColumns";

const RENDER_CAP = 250;

export default function Screen() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [preset, setPreset] = useState("compounders");
  // One currency at a time, never a mixed column. There is no FX rate in the
  // store to normalise with, and Toyota's revenue is 29.9 trillion yen -- in a
  // shared column it and every other JPY filer sort above every American one,
  // and no filter the reader applies fixes it. The margins, growth rates and
  // returns are dimensionless and compare across all of them regardless.
  const [currency, setCurrency] = useState("USD");
  const [view, setView] = useState("business");
  const [f, setF] = useState({ minRev: 100, minOp: 20, minRoe: 15, minFcf: 0 });
  const [showStale, setShowStale] = useState(false);
  const [showFlagged, setShowFlagged] = useState(false);
  const [sort, setSort] = useState({ key: "revenue", dir: -1 });
  const COLUMNS = VIEWS[view].columns;

  useEffect(() => {
    fetch("/screen.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setData)
      .catch((e) => setError(String(e.message || e)));
  }, []);

  const chooseView = (id) => {
    setView(id);
    // The old sort key may not be a column in the new view -- sorting a
    // valuation table by `revenueGrowth` would silently order it by something
    // the reader cannot see.
    if (!VIEWS[id].columns.some((c) => c.key === sort.key)) {
      setSort({ key: VIEWS[id].sort, dir: -1 });
    }
  };

  const choosePreset = (id) => {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id);
    setF({ minRev: f.minRev, ...p.apply() });
  };

  const all = data?.rows || [];

  const rows = useMemo(() => {
    const keep = all.filter((r) => {
      if (r.currency !== currency) return false;
      if (!showStale && r.stale) return false;
      if (!showFlagged && r.marginImplausible) return false;
      if (f.minRev != null && (r.revenue || 0) < f.minRev * 1e6) return false;
      // A missing metric is not a failing metric, but it cannot pass a
      // threshold either -- so a filter on it excludes the row, and the count
      // of what was excluded is on screen.
      if (f.minOp != null && !(r.operatingMargin * 100 >= f.minOp)) return false;
      if (f.minRoe != null && !(r.roe * 100 >= f.minRoe)) return false;
      if (f.minFcf != null && !(r.fcfMargin * 100 >= f.minFcf)) return false;
      if (f.minCagr != null && !(r.revenueCagr3 * 100 >= f.minCagr)) return false;
      if (f.minCurrent != null && !(r.currentRatio >= f.minCurrent)) return false;
      if (f.maxLeverage != null && !(r.netDebtToFcf != null
                                     && r.netDebtToFcf <= f.maxLeverage)) return false;
      // A missing P/E is a company with no quote or no profit. Either way it
      // cannot clear a P/E threshold, so it is excluded rather than assumed.
      if (f.maxPe != null && !(r.pe != null && r.pe > 0 && r.pe <= f.maxPe)) return false;
      return true;
    });
    const { key, dir } = sort;
    return keep.sort((a, b) => {
      const x = a[key], y = b[key];
      if (x == null && y == null) return 0;
      if (x == null) return 1;   // nulls last, in both directions
      if (y == null) return -1;
      return x > y ? dir : x < y ? -dir : 0;
    });
  }, [all, f, currency, showStale, showFlagged, sort]);

  if (error) {
    return (
      <section className="wide">
        <h2>Screen</h2>
        <div className="explain">Could not load the screen data: {error}</div>
      </section>
    );
  }
  if (!data) {
    return (
      <section className="wide">
        <h2>Screen</h2>
        <div className="explain">Loading the filing population…</div>
      </section>
    );
  }

  const active = PRESETS.find((p) => p.id === preset);
  const shown = Math.min(rows.length, RENDER_CAP);

  return (
    <section className="wide">
      <h2>Screen every company that files with the SEC</h2>

      <div className="explain">
        <b>{data.companies.toLocaleString("en-US")} companies</b> across{" "}
        {Object.keys(data.currencies).length}{" "}reporting currencies, built from
        SEC&rsquo;s own XBRL archive — every annual figure each of them has tagged, going back
        to 2008. Not a vendor&rsquo;s list and not a watchlist: this is the filing
        population. <b>The price view divides today&rsquo;s market value by each
        company&rsquo;s own filed figures</b>, so a P/E here is built from the year
        named in its row — never from a forecast.
      </div>

      <div className="screenbar">
        <div className="presets">
          {PRESETS.map((p) => (
            <button key={p.id} type="button"
                    className={p.id === preset ? "on" : ""}
                    onClick={() => choosePreset(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="views">
          {Object.entries(VIEWS).map(([id, v]) => (
            <button key={id} type="button" className={id === view ? "on" : ""}
                    onClick={() => chooseView(id)}>
              {v.label}
            </button>
          ))}
        </div>
        <label className="minrev">
          currency
          <select value={currency}
                  onChange={(e) => setCurrency(e.target.value)}>
            {Object.entries(data.currencies)
              .sort((a, b) => b[1] - a[1])
              .map(([c, n]) => (
                <option key={c} value={c}>{c} ({n.toLocaleString("en-US")})</option>
              ))}
          </select>
        </label>
        <label className="minrev" style={{ marginLeft: 0 }}>
          revenue at least
          <select value={f.minRev ?? 0}
                  onChange={(e) => setF({ ...f, minRev: Number(e.target.value) })}>
            <option value={0}>any</option>
            <option value={10}>10M</option>
            <option value={100}>100M</option>
            <option value={1000}>1B</option>
            <option value={10000}>10B</option>
          </select>
        </label>
      </div>

      {active.note && <div className="finding">{active.note}</div>}

      <div className="screencount">
        <b>{rows.length.toLocaleString("en-US")}</b> of the{" "}
        {(data.currencies[currency] || 0).toLocaleString("en-US")} companies
        reporting in {currency} match
        {rows.length > RENDER_CAP && <> · showing the first {RENDER_CAP} by {sort.key}</>}
        {data.adrRefused > 0 && (
          // A blank that cannot say why reads as "not computed". These are
          // refusals: a foreign listing's quoted price is per depositary
          // share, and without the ratio on file the market cap would be
          // wrong by it -- Toyota's was ten times the company.
          <> · {data.adrRefused.toLocaleString("en-US")} foreign listings show no
          market cap: depositary ratio not on file</>
        )}
        <span className="excl">
          <label>
            <input type="checkbox" checked={showStale}
                   onChange={(e) => setShowStale(e.target.checked)} />
            include {data.stale} whose latest figure predates 2025
          </label>
          <label>
            <input type="checkbox" checked={showFlagged}
                   onChange={(e) => setShowFlagged(e.target.checked)} />
            include {data.implausible} reporting income above revenue
          </label>
        </span>
      </div>

      <div className="chart-scroll">
        <table className="screen">
          <thead>
            <tr>
              {COLUMNS.map((c) => {
                const on = sort.key === c.key;
                return (
                  // The control is a button, not a click handler on the `th`.
                  // A bare `<th onClick>` is unreachable by keyboard and
                  // announces nothing, so sorting existed only for people using
                  // a mouse. `aria-sort` puts the current order on the column
                  // itself, which is where a screen reader looks for it.
                  <th key={c.key} style={{ width: c.w }}
                      aria-sort={on ? (sort.dir === -1 ? "descending" : "ascending")
                                    : "none"}
                      // A right-aligned header over a left-aligned column reads
                      // as belonging to the column beside it.
                      className={[on ? "sorted" : "", c.kind === "name" ? "left" : ""]
                        .filter(Boolean).join(" ")}>
                    <button type="button" onClick={() => setSort({
                      key: c.key, dir: on ? -sort.dir : -1,
                    })}>
                      {c.label}
                      {on ? (sort.dir === -1 ? " ▾" : " ▴") : ""}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, RENDER_CAP).map((r) => (
              <tr key={r.cik}>
                {COLUMNS.map((c) => {
                  const v = r[c.key];
                  if (c.kind === "text") {
                    // The ticker is the way into everything else the site
                    // knows about the company, so it is a link to its page.
                    return (
                      <td key={c.key} className="rowlabel">
                        {v ? <Link href={`/co/${v}`} className="tick">{v}</Link> : "—"}
                        {r.marginImplausible && <span className="flag" title="operating income exceeds revenue">!<span className="vis-note"> operating income exceeds revenue</span></span>}
                      </td>
                    );
                  }
                  if (c.kind === "name") {
                    return (
                      <td key={c.key} className="coname"
                          title={r.revenueTag ? `revenue tagged as ${r.revenueTag}` : ""}>
                        {v || "—"}
                        {r.revenueTag && <span className="vis-note">revenue tagged as {r.revenueTag}</span>}
                      </td>
                    );
                  }
                  if (c.kind === "year") {
                    return (
                      <td key={c.key} className={r.stale ? "warn" : "secondary"}>
                        {String(v).slice(0, 7)}
                      </td>
                    );
                  }
                  const text = c.kind === "money" ? money(v)
                    : c.kind === "pct" ? pct(v)
                    : c.kind === "price"
                      ? (v == null ? "—" : v.toLocaleString("en-US",
                          { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
                    : num(v);
                  const plain = c.key === "fromHigh";
                  const good = !plain && c.kind === "pct" && v != null && v > 0;
                  const bad = !plain && c.kind === "pct" && v != null && v < 0;
                  return (
                    <td key={c.key} className={good ? "good" : bad ? "warn" : ""}>
                      {text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details className="disc">
        <summary>What this can and cannot tell you</summary>
        <div className="discbody">
          <p>
            <b>Every figure is the company&rsquo;s own filed number</b>, taken from
            the most recently published version of that year — so a restated
            figure appears as the filer last stated it, and the year each row
            describes is a column rather than an assumption.
          </p>
          <p>
            <b>Balance-sheet items are matched to the revenue year</b>, never to
            their own latest. Pairing 2025 revenue with 2019 equity produces a
            return on equity that looks completely ordinary and means nothing.
          </p>
          <p>
            <b>A blank is not a zero.</b> Gross margin is present for{" "}
            {data.coverage.grossMargin.toLocaleString("en-US")} of{" "}
            {data.companies.toLocaleString("en-US")} companies because many
            filers never tag gross profit — banks and insurers have no meaningful
            cost of revenue to report. A dash means the company did not file it,
            not that it is nil.
          </p>
          <p>
            <b>A market cap needs the price and the accounts in the same
            currency.</b> SAP reports in euros and its US listing trades in
            dollars; a dollar market cap over euro revenue is wrong by the
            exchange rate and looks entirely plausible. There is no FX rate
            behind this page, so where the two differ the valuation columns are
            blank rather than wrong. Share counts are also corrected for any
            split since the last filing — Nvidia&rsquo;s 10-for-1 would
            otherwise put its market cap out by a factor of ten.
          </p>
          <p>
            <b>Prices are quotes, not evidence.</b> They carry no filing behind
            them and no point-in-time provenance, they are never an input to a
            sealed decision, and they exist only for companies that still trade.
            Nothing here can serve as a null model or a backtest for that reason.
          </p>
          <p>
            <b>One currency at a time, never a mixed column.</b> There is no FX
            rate in this store to convert with, and Toyota&rsquo;s revenue is
            29.9 trillion yen — in a shared column it and every other JPY filer
            sort above every American one, and no filter would fix that. So the
            revenue, cash flow and net debt columns are always in the currency
            selected above. Every other column is a ratio, which is
            dimensionless and compares across all of them regardless: SAP&rsquo;s
            operating margin means the same thing whether it is struck in euros
            or dollars.
          </p>
          <p>
            <b>The valuation columns pair a fresh price with dated accounts.</b>
            Every ratio uses the earnings, revenue and equity of the year in that
            row&rsquo;s <i>year</i> column — so for a company that last filed in
            2023, a P/E here is today&rsquo;s price over 2023&rsquo;s profit. That
            is the honest construction, and it is why the year is a column rather
            than a footnote.
          </p>
        </div>
      </details>

      <div className="foot">
        SEC XBRL company facts, archive of {data.asOf} · built{" "}
        {data.builtAt.slice(0, 16).replace("T", " ")} UTC · not advice
      </div>
    </section>
  );
}
