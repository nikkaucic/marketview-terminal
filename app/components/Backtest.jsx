// How the formula would have done. The deterministic recipe -- the part of a
// decision that is arithmetic, with no analyst in it -- replayed on every
// cohort company's past annual filings and each April, seeing only what was
// public on the day, then graded against holding the way the track record
// grades. The figures come from the engine's export (snapshot.backtest); this
// file renders and cannot compute.
//
// Two things this panel refuses to do. It never picks a best cell: the
// pre-registered primary is headlined with its Holm-corrected p and the size
// of the family it was corrected over, whatever the other cells say. And it
// never lets a number travel without the survivor sentence: every company
// here still trades and was chosen in 2026, which flatters a BUY and punishes
// an AVOID, so only a failed BUY or a successful AVOID is a finding.

const int = (v) => (v == null ? "—" : v.toLocaleString("en-US"));
const p = (v) => (v == null ? "—" : v < 0.001 ? "<0.001" : v.toFixed(3));
const rho = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}`);
const pctOf = (v) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const when = (iso) => (iso ? String(iso).slice(0, 16).replace("T", " ") : "—");
const plural = (n, word) => `${int(n)} ${word}${n === 1 ? "" : "s"}`;

const TITLE = "How the formula would have done";

function Frame({ id, children }) {
  return (
    <section id={id} className="wide">
      <h2>
        {TITLE}
        <em className="h2sub"> — the arithmetic replayed on past filings, no analyst in it</em>
      </h2>
      {children}
    </section>
  );
}

// The pre-registered cells, identified by the two fields the export writes on
// every cell -- `design` and `benchmark` -- never by matching a name. The
// primary is the signed-gap design against the sector fund; the AVOID row is
// the rank-sum design against the sector fund. Nothing here ranks cells by
// their p.
const isPrimary = (c) => c.design === "signed_gap" && c.benchmark === "sector";
const isAvoid = (c) => c.design === "avoid_rank_sum" && c.benchmark === "sector";

export default function Backtest({ panel, id }) {
  if (!panel) {
    return (
      <Frame id={id}>
        <div className="unavailable">
          no backtest export in this snapshot — the replay has not been run, or its export has
          not been merged
          <div className="sub" style={{ marginTop: 6 }}>
            An absence, stated. Nothing here is a verdict about the formula or about any company.
          </div>
        </div>
      </Frame>
    );
  }
  if (!panel.ok) {
    return (
      <Frame id={id}>
        <div className="unavailable">
          this panel could not be built when the snapshot was made — {panel.error || "no reason recorded"}
          <div className="sub" style={{ marginTop: 6 }}>
            It is missing from this page rather than wrong on it. A failure to render, not a
            finding about the formula.
          </div>
        </div>
      </Frame>
    );
  }

  const years = panel.byYear || [];
  const stages = panel.refusalsByStage || [];
  const c = panel.cohort || {};
  const prov = panel.provenance || {};
  const pre = panel.preregistration || {};
  const clock = panel.clock || {};
  const t = panel.test;
  const cells = t?.cells || [];
  const family = t?.cellsInFamily ?? 6;
  const prim = cells.find(isPrimary) || null;
  const avoid = cells.find(isAvoid) || null;
  const excluded = years.filter((y) => (y.abstentionShare ?? 0) > 0.5);

  return (
    <Frame id={id}>
      {/* The space after </b> is explicit: the JSX compiler drops the leading
          space of a text node that also carries an HTML entity. */}
      <div className="explain">
        <b>What this is.</b>{" "}The part of a decision that is arithmetic — the three cash-flow
        stories, the discount rate, the count of past windows that price the shares below the
        day&rsquo;s close, the conviction score and the BUY / WAIT / AVOID rule — run on every
        cohort company at each past annual filing since 2011 and on the first trading day of
        each April, seeing only what was public that day. No analyst read anything; nothing here
        is a sealed decision and none of it touches the record. Each row is then graded the way
        the track record grades: the shares&rsquo; total return over the following year beside
        the sector fund and SPY. WAIT and NO ACTION are abstentions; a year where more than
        half the answers abstain has no evaluable output for the AVOID-against-the-rest test,
        while the two ranking tests keep the year, since the gap is computed for every decided
        name whatever its label.
      </div>

      <div className="finding">
        {plural(c.decisions, "decision")} and {plural(c.refusals, "refusal")} across{" "}
        {plural(c.names, "name")} and {plural(years.length, "year")}.{" "}
        {t && prim ? (
          <>
            The pre-registered primary test — {prim.name}, against the sector — gives a mean rank
            correlation of {rho(prim.rhoMean ?? prim.statistic)} over {prim.clusters} years, Holm
            p {p(prim.pHolm)} across {family} cells: <b>{prim.verdict}</b>.
          </>
        ) : (
          "The pre-registered test has not been run; nothing here is a verdict."
        )}
      </div>

      <div className="caption">
        By year <em>— every fraction with its denominator; eligible is decided plus refused; WAIT and NO ACTION are abstentions</em>
      </div>
      <div className="chart-scroll">
        <table className="bt-table">
          <thead>
            <tr>
              <th>year</th>
              <th>eligible</th>
              <th>decided</th>
              <th>BUY</th>
              <th>WAIT</th>
              <th>AVOID</th>
              <th>NO ACTION</th>
              <th>refused</th>
              <th>abstention</th>
            </tr>
          </thead>
          <tbody>
            {years.map((y) => {
              const abst = (y.wait || 0) + (y.noAction || 0);
              const out = (y.abstentionShare ?? 0) > 0.5;
              return (
                <tr key={y.year}>
                  <td className="rowlabel">{y.year}</td>
                  <td>{int(y.eligible)}</td>
                  <td>{int(y.decided)}</td>
                  <td className={y.buy ? "" : "secondary"}>{int(y.buy)}</td>
                  <td className={y.wait ? "" : "secondary"}>{int(y.wait)}</td>
                  <td className={y.avoid ? "" : "secondary"}>{int(y.avoid)}</td>
                  <td className={y.noAction ? "" : "secondary"}>{int(y.noAction)}</td>
                  <td className={y.refused ? "" : "secondary"}>{int(y.refused)}</td>
                  <td className={out ? "warn" : ""}>
                    {abst} of {int(y.decided)} · {pctOf(y.abstentionShare)}
                    {out && <span className="badge">no evaluable output for AVOID vs rest</span>}
                  </td>
                </tr>
              );
            })}
            {years.length === 0 && (
              <tr><td colSpan={9} className="left secondary">no years in the export</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {stages.length > 0 && (
        <>
          <div className="caption">
            Refusals by stage <em>— a refusal is a row in the record, never a dropped case</em>
          </div>
          <div className="chart-scroll">
            <table>
              <thead>
                <tr><th>stage</th><th>refusals</th></tr>
              </thead>
              <tbody>
                {stages.map((s) => (
                  <tr key={s.stage}>
                    <td className="rowlabel">{s.stage}</td>
                    <td>{int(s.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* The clock. An outcome window is measured only once prices past its
          end exist; until then it is open, not a row. */}
      <div className="state">
        <b>{int(clock.marksDone)}</b> of {int(clock.marksTotal)} outcome windows measured
        {clock.firstDue ? `; the next falls due ${clock.firstDue}` : ""}.{" "}
        <span className="sub">
          A window is measured only once prices past its end exist. Until then it is open — not
          a row, and not a zero.
        </span>
      </div>

      {t ? (
        <>
          <div className="caption">
            The pre-registered result{" "}
            <em>
              — fixed on {t.fixedOn}; written once and never updated
              {t.seed != null ? `; permutation seed ${t.seed}` : ""}
            </em>
          </div>
          <div className="state">
            <b>Primary.</b>{" "}
            {prim ? (
              <>
                {prim.name}, against the {prim.benchmark}: mean rank correlation{" "}
                <b className="mono">{rho(prim.rhoMean ?? prim.statistic)}</b> over {prim.clusters}{" "}
                years; p <span className="mono">{p(prim.pRaw)}</span> raw,{" "}
                <b className="mono">{p(prim.pHolm)}</b> after Holm over <b>{family}</b> cells in
                the family. Verdict <b>{prim.verdict}</b>.
                {prim.mde != null && (
                  <span className="sub">
                    {" "}The smallest correlation this many years could have detected, roughly:{" "}
                    {rho(prim.mde)}, at the corrected alpha the verdict was decided at.
                  </span>
                )}
                {prim.biasDirection && <span className="sub"> {prim.biasDirection}.</span>}
              </>
            ) : (
              <span className="warn">no signed-gap-against-sector cell in the export</span>
            )}
          </div>
          <div className="chart-scroll">
            <table className="bt-table">
              <thead>
                <tr>
                  <th>cell</th>
                  <th className="left">against</th>
                  <th>rho / statistic</th>
                  <th>years</th>
                  <th>p raw</th>
                  <th>p Holm</th>
                  <th className="left">verdict</th>
                  <th>MDE ≈</th>
                  <th className="left">bias</th>
                </tr>
              </thead>
              <tbody>
                {cells.map((x, i) => (
                  <tr key={`${x.name}-${x.benchmark}-${i}`}>
                    <td className="rowlabel">
                      {x.design || x.name}
                      {isPrimary(x) && <span className="badge">primary</span>}
                    </td>
                    <td className="left">{x.benchmark}</td>
                    <td>{rho(x.rhoMean ?? x.statistic)}</td>
                    <td>{int(x.clusters)}</td>
                    <td>{x.pRaw == null ? <span className="secondary">descriptive</span> : p(x.pRaw)}</td>
                    <td>{x.pHolm == null ? <span className="secondary">—</span> : p(x.pHolm)}</td>
                    <td className="left">{x.verdict || "—"}</td>
                    <td className="secondary">{rho(x.mde)}</td>
                    <td className="left clause">{x.biasDirection || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {avoid && (
            <div className="state">
              <b>AVOID against the rest.</b> Against the {avoid.benchmark}, statistic{" "}
              <span className="mono">{rho(avoid.statistic ?? avoid.rhoMean)}</span> over{" "}
              {avoid.clusters} years; p {p(avoid.pRaw)} raw, {p(avoid.pHolm)} after Holm. Verdict{" "}
              <b>{avoid.verdict}</b>.
              {avoid.biasDirection && <span className="sub"> {avoid.biasDirection}.</span>}
            </div>
          )}
          {(t.perYear || []).length > 0 && (
            <>
              <div className="caption">
                Per year <em>— the primary&rsquo;s correlation, against the sector fund and against SPY, and the abstention share, each cluster on its own; an all-refused year is a row</em>
              </div>
              <div className="chart-scroll">
                <table className="bt-table">
                  <thead>
                    <tr>
                      <th>year</th>
                      <th>eligible</th>
                      <th>decided</th>
                      <th>refused</th>
                      <th>names measured</th>
                      <th>rho</th>
                      <th>rho vs SPY</th>
                      <th>abstention</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.perYear.map((y) => (
                      <tr key={y.year} className={y.excluded ? "untestable" : ""}>
                        <td className="rowlabel">{y.year}</td>
                        <td>{int(y.eligible)}</td>
                        <td>{int(y.decided)}</td>
                        <td className={y.refused ? "" : "secondary"}>{int(y.refused)}</td>
                        <td>{int(y.n)}</td>
                        <td>{rho(y.rho)}</td>
                        <td>{rho(y.rhoSpy)}</td>
                        <td className={y.avoidExcluded ? "warn" : ""}>
                          {y.abstention ? `${y.abstention.k} of ${y.abstention.n} · ` : ""}
                          {pctOf(y.abstentionShare)}
                          {y.avoidExcluded && <span className="badge">excluded from AVOID vs rest</span>}
                          {y.excluded && y.reason && <span className="badge">{y.reason}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {(t.leakAudit || []).length > 0 && (
            <>
              <div className="caption">Leak audit <em>— every check, with its count</em></div>
              <div className="audit-strip">
                {t.leakAudit.map((k, i) => (
                  <span key={i} className={k.pass ? "pass" : "fail"} title={k.check}>
                    {k.pass ? "pass" : "FAIL"} · {k.check} · {k.count ?? "—"}
                  </span>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <div className="state">
          The pre-registered test has not been run; nothing here is a verdict.
        </div>
      )}

      <div className="caption">Provenance <em>— what this run was, fixed before it ran</em></div>
      <dl className="detail prov">
        <div>
          <dt>pre-registration</dt>
          <dd className="mono">
            {pre.path ? `${pre.path} · ` : ""}commit {pre.commit || "—"} · sha256 {pre.sha256 || "—"} · committed {when(pre.committedAt)}
          </dd>
        </div>
        <div><dt>engine commit</dt><dd className="mono">{prov.engineCommit || "—"}</dd></div>
        <div><dt>cases hash</dt><dd className="mono">{prov.casesHash || "—"}</dd></div>
        <div><dt>cache manifest hash</dt><dd className="mono">{prov.cacheManifestHash || "—"}</dd></div>
        <div>
          <dt>run</dt>
          <dd className="mono">{prov.runId || "—"}{prov.runScope ? ` (${prov.runScope})` : ""} · {when(prov.ranAt)}</dd>
        </div>
        {prov.sicSourceNote && (
          <div>
            <dt>sector benchmark</dt>
            <dd>{prov.sicSourceNote}{prov.sicSources?.length ? ` (${prov.sicSources.join(", ")})` : ""}</dd>
          </div>
        )}
        <div>
          <dt>versions</dt>
          <dd className="mono">
            {Object.entries(prov.versions || {}).map(([k, v]) => `${k}: ${v}`).join(" · ") || "—"}
          </dd>
        </div>
      </dl>

      {excluded.length > 0 && (
        <p className="foot">
          {excluded.length} year{excluded.length === 1 ? "" : "s"} with more than half the answers
          abstaining ({excluded.map((y) => y.year).join(", ")}) carry no evaluable output for the
          AVOID-against-the-rest test and are excluded from it; the two ranking tests keep them.
        </p>
      )}
      <p className="foot">{panel.survivor}</p>
      <p className="foot">
        <code>{panel.version}</code>. Cohort {c.label || "—"}. Not advice, and not an entry rule.
      </p>
    </Frame>
  );
}
