// Four published effects, tested across every listed SEC filer. The engine's
// pre-registered study `factors-1.0.0` (docs/factors-preregistration.md in the
// engine repo): each month every eligible company is ranked on a number from
// its filings or its own price history, and the question is whether that
// ranking predicted the next month's returns. This file renders the engine's
// export and cannot compute.
//
// What it refuses to do. It never shows a per-company figure: the price
// vendor's terms are unreviewed, so the export carries aggregates only. It
// never shows a result that has not been fixed: an unfixed study is a stated
// absence. And it never lets a verdict travel without the survivor sentence,
// because every company here is listed today.

const int = (v) => (v == null ? "—" : v.toLocaleString("en-US"));
const p = (v) => (v == null ? "—" : v < 0.001 ? "<0.001" : v.toFixed(3));
const rho = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(3)}`);
const t = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}`);
const pct = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(2)}%`);
const size = (v) => (v == null ? "—" : v.toFixed(3));

const NAMES = {
  gross_profitability: ["Profitability", "gross profit ÷ assets", "higher → better"],
  accruals: ["Accruals", "(income − cash flow) ÷ assets", "higher → worse"],
  net_issuance: ["Share issuance", "change in shares, same filing", "higher → worse"],
  momentum: ["Momentum", "return, 12 months to 1 month ago", "higher → better"],
};

function Frame({ id, children }) {
  return (
    <section id={id} className="wide">
      <h2>
        Four published effects
        <em className="h2sub"> — tested across every listed filer, rules fixed before any price was fetched</em>
      </h2>
      {children}
    </section>
  );
}

// Monthly rank correlations as a strip of bars around zero. A signal shows as
// a strip that leans one way month after month, not as one tall bar.
function Strip({ months }) {
  const rows = (months || []).filter((m) => typeof m.rho === "number");
  if (rows.length === 0) return <span className="secondary">—</span>;
  const w = 180;
  const h = 28;
  const max = Math.max(0.15, ...rows.map((m) => Math.abs(m.rho)));
  const step = w / rows.length;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img"
         aria-label={`${rows.length} monthly rank correlations`}>
      <line x1="0" x2={w} y1={h / 2} y2={h / 2} stroke="var(--text-faint)" strokeWidth="0.5" />
      {rows.map((m, i) => {
        const len = (Math.abs(m.rho) / max) * (h / 2 - 1);
        return (
          <rect key={m.formation} x={i * step} width={Math.max(0.6, step - 0.4)}
                y={m.rho >= 0 ? h / 2 - len : h / 2} height={len}
                fill={m.rho >= 0 ? "var(--green)" : "var(--red)"} opacity="0.75" />
        );
      })}
    </svg>
  );
}

function Table({ result, holdout, diagnostic }) {
  const hold = Object.fromEntries((holdout?.cells || []).map((c) => [c.factor, c]));
  return (
    <div className="chart-scroll">
      <table>
        <thead>
          <tr>
            <th className="left">effect</th>
            <th className="left">rule</th>
            <th>months</th>
            <th>mean monthly rank correlation</th>
            <th>p (Holm, 4)</th>
            <th>Newey–West t</th>
            <th>smallest detectable</th>
            <th className="left">verdict</th>
            <th className="left">holdout 2020–</th>
            <th className="left">survivorship</th>
            <th className="left">each month</th>
          </tr>
        </thead>
        <tbody>
          {result.cells.map((c) => {
            const [name, def, dir] = NAMES[c.factor] || [c.factor, "", ""];
            const h = hold[c.factor];
            const diag = diagnostic?.factors?.[c.factor];
            return (
              <tr key={c.factor}>
                <td className="rowlabel">{name}</td>
                <td className="left secondary">{def} · {dir}</td>
                <td>{int(c.usable)}</td>
                <td>{rho(c.mean)}</td>
                <td>{p(c.pHolm)}</td>
                <td>{t(c.nwT)}</td>
                <td className="secondary">{size(c.mde)}</td>
                <td className="left"><b>{c.verdict}</b></td>
                <td className="left">
                  {h && h.verdict === "DESCRIBED" ? (
                    // Not tested: only a main-window signal is. A described
                    // number is shown, labelled, and never read as a finding.
                    <span className="secondary">described, not tested · {rho(h.mean)}</span>
                  ) : h ? (
                    <>
                      <b>{h.verdict}</b>{" "}
                      <span className="secondary">{rho(h.mean)}{h.p != null ? ` · p ${p(h.p)}` : ""}</span>
                    </>
                  ) : (
                    <span className="secondary">not yet fixed</span>
                  )}
                </td>
                <td className="left">
                  {c.factor === "momentum" ? (
                    <span className="secondary">cannot be measured</span>
                  ) : diag ? (
                    <span className={diag.label === "survivor bias material" ? "warn" : "secondary"}>
                      {diag.label}
                    </span>
                  ) : (
                    <span className="secondary">—</span>
                  )}
                </td>
                <td className="left"><Strip months={c.months} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}


// Survivorship-free published series beside ours. Researchers with the full
// professional database -- dead companies included -- publish monthly
// long-short returns for close versions of the same four effects. Shown as a
// description only: the verdict above was fixed under pre-registration, and
// these series differ in definition, breakpoints, weighting and rebalancing.
const monthly = (d) =>
  !d || !d.months ? "—" : `${d.mean > 0 ? "+" : ""}${(d.mean * 100).toFixed(2)}%`;
const tstat = (d) => (!d || d.nwT == null ? "" : `t ${d.nwT > 0 ? "+" : ""}${d.nwT.toFixed(1)}`);
const corr = (c) => (!c || c.r == null ? "—" : c.r.toFixed(2));
const COLUMNS = [
  ["ours", "ours · listed today"],
  ["jkp_ew", "JKP · equal-weighted"],
  ["jkp_vw", "JKP · value-weighted"],
  ["french_ew", "French · equal-weighted"],
  ["french_vw", "French · value-weighted"],
];

function External({ external }) {
  if (!external) return null;
  const windows = [["main", "Aug 2012 – Jan 2020"], ["holdout", "Feb 2020 onward"]];
  return (
    <>
      <div className="caption">
        Beside survivorship-free data{" "}
        <em>— the same effects, computed by researchers whose data includes companies that no longer trade</em>
      </div>
      <div className="explain">
        Our study only had companies that are still listed. These published series include the ones
        that failed, were bought or went private. Each cell is the average monthly return of buying
        the predicted winners and shorting the predicted losers, over the same months, with its
        Newey–West t beside it. If a published series earned clearly more than ours, the missing
        companies were hiding part of the effect.
      </div>
      <div className="chart-scroll">
        <table>
          <thead>
            <tr>
              <th className="left">effect</th>
              <th className="left">months of return</th>
              {COLUMNS.map(([k, label]) => <th key={k}>{label}</th>)}
              <th>ours moves with JKP (correlation)</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(external.effects).map(([factor, e]) =>
              windows.map(([w, label], i) => {
                const W = e.windows?.[w] || {};
                return (
                  <tr key={`${factor}-${w}`}>
                    <td className="rowlabel">{i === 0 ? (NAMES[factor] || [factor])[0] : ""}</td>
                    <td className="left secondary">{label}</td>
                    {COLUMNS.map(([k]) => (
                      <td key={k} className={k === "ours" ? "" : "secondary"}>
                        {monthly(W[k])} <span className="secondary">{tstat(W[k])}</span>
                      </td>
                    ))}
                    <td className="secondary">{corr(W.correlationWithOurs?.jkp_ew)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <p className="foot">
        Descriptive, not a test: five series, four effects and two periods make forty numbers, and
        the largest t among them is not evidence on its own. JKP sorts into thirds, excludes
        microcaps from its breakpoints and ends December 2025. French sorts into tenths with NYSE
        breakpoints, includes financials, sorts accruals and share issuance once a year, has no gross
        profitability sort (operating profitability stands in), and ends July 2026. Ours uses tenths,
        a $300 million floor, no financials, monthly sorts from filings; its averages are exposed to
        the unexplained price jumps the audit disclosed. Sources:{" "}
        <a href="https://jkpfactors.com" rel="noreferrer">JKP Global Factor Data</a> (Jensen, Kelly
        and Pedersen), licensed CC BY-NC 4.0; the{" "}
        <a href="https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html" rel="noreferrer">
          Kenneth R. French Data Library
        </a>
        {external.sources?.french?.vintage?.[0] ? `, ${external.sources.french.vintage[0].replace("This file was created using the ", "").replace(".", "")}` : ""}.
      </p>
    </>
  );
}

export default function Factors({ panel, id }) {
  if (!panel || !panel.ok) {
    return (
      <Frame id={id}>
        <div className="unavailable">
          no factor study in this build
          <div className="sub" style={{ marginTop: 6 }}>
            An absence, stated. Nothing here is a verdict about any effect or any company.
          </div>
        </div>
      </Frame>
    );
  }
  const main = panel.main;
  const signals = (main?.cells || []).filter((c) => c.verdict === "SIGNAL");

  return (
    <Frame id={id}>
      <div className="explain">
        <b>What this asks.</b> Four effects that decades of published research found across
        thousands of companies: profitable companies, companies whose earnings are backed by
        cash, companies that shrink their share count, and stocks that have been rising. Each
        month from July 2012, every listed company with the number is ranked on it, and the
        question is whether that ranking predicted the next month&rsquo;s returns. Companies under
        $300 million, financial firms and shell companies are left out. The rules, the test and
        the reading of the result were committed before a single price was fetched.
      </div>

      {main ? (
        <>
          <div className="finding">
            {signals.length === 0
              ? "In the main window, July 2012 to December 2019, none of the four rankings predicted next month's returns once corrected for testing four."
              : `In the main window, July 2012 to December 2019: ${signals.map((c) => (NAMES[c.factor] || [c.factor])[0]).join(", ")} predicted next month's returns after correcting for testing four.`}
          </div>
          <Table result={main} holdout={panel.holdout} diagnostic={panel.diagnostic} />
          <p className="foot">
            A monthly rank correlation of +0.03 is what survives in published work; zero would not
            be surprising for any one effect. The test is over months, not companies, because
            companies move together inside a month. &ldquo;Smallest detectable&rdquo; is the
            correlation this many months could have found. The holdout, January 2020 onward, was
            untouched until the main verdict was written, and only a main-window signal is tested
            on it. Survivorship &ldquo;material&rdquo; means the companies missing today are
            spread unevenly across the ranking, so the effect cannot be a scorecard candidate
            until companies that stopped trading are in the data.
          </p>
          <External external={panel.external} />
        </>
      ) : (
        <div className="state">
          The pre-registered test has not been fixed; nothing here is a verdict.
        </div>
      )}

      <div className="state">
        <b>Read this first.</b> {panel.survivor}
      </div>
      <p className="foot">
        {panel.notice}{" "}
        {panel.preregistration ? (
          <>
            Pre-registered in commit <code>{String(panel.preregistration.commit).slice(0, 7)}</code>{" "}
            on {String(panel.preregistration.committedAt).slice(0, 10)}
            {main?.fixedOn ? `; verdict fixed ${main.fixedOn}` : ""}
            {panel.provenance?.fetch_log_hash
              ? `; prices frozen under fetch log ${String(panel.provenance.fetch_log_hash).slice(0, 12)}`
              : ""}
            .
          </>
        ) : null}
      </p>
    </Frame>
  );
}
