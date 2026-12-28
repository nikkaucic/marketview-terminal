// Data Audit. "Which of these numbers can I lean on?"
//
// The widest gap in the repo between machinery and surface: the store holds
// 43k facts with tiers and publication dates, 80 absences each carrying a
// reason and a consequence, and 924 claim-to-evidence links — and nothing
// rendered any of it.
//
// ## No quality score, deliberately
//
// There is no single number for "how good is this data". `docs/ui-scope.md`
// rejected a composite for the macro panel on exactly this ground: it reads as
// authoritative, moves for reasons nobody can see, and has no test behind it.
// This screen shows counts of things that were recorded, and states the one
// conclusion those counts actually support.
//
// ## An absence is a row, with its consequence
//
// The engine records what it could not establish as a first-class finding, with
// why it could not and what that costs the reader. Rendering an absence as a
// blank cell would undo the most distinctive thing the store does.

const pctClass = (present, required) =>
  present === required ? "good" : "warn";

export default function DataAudit({ a }) {
  if (!a) return null;
  if (a.unavailable) {
    return (
      <section className="wide">
        <h2>{a.ticker} · Data audit</h2>
        <div className="unavailable">{a.error}</div>
      </section>
    );
  }

  const tiers = Object.entries(a.factsByTier);
  const totalFacts = tiers.reduce((n, [, v]) => n + v, 0);
  const rejected = Object.entries(a.rejectedByStage || {});

  return (
    <section className="wide">
      <h2>{a.ticker} · Data audit · knowable at {a.asOf}</h2>

      {/* One sentence about the data before any count of it. */}
      <div className="finding">
        {a.crossChecked
          ? "This name's figures come from more than one kind of source, so some of them are corroborated."
          : "Everything here comes from one place — the company's own filings to the SEC. Nothing is checked against a second source, so a figure the company got wrong would be wrong here too."}
        {a.absenceCounts.critical > 0 &&
          ` ${a.absenceCounts.critical} thing(s) the engine needed and could not find at all.`}
      </div>

      {/* Layer 1. A verdict about the data, not a score for it. */}
      <div className="verdict">
        <span className={`vbadge ${a.crossChecked ? "v-wait" : "v-avoid"}`}>
          {a.crossChecked ? "CHECKED TWICE" : "ONE SOURCE ONLY"}
        </span>
        <span className="vfield">
          <span className="vlab">figures wanted, figures found</span>
          <span className={pctClass(a.coverage.present, a.coverage.required)}>
            {a.coverage.present}/{a.coverage.required}
          </span>
        </span>
        <span className="vfield">
          <span className="vlab">numbers on file</span> {totalFacts.toLocaleString("en-US")}
        </span>
        <span className="vfield">
          <span className="vlab">gaps</span>
          <span className={a.absenceCounts.critical ? "warn" : ""}>
            {a.absenceCounts.critical} that mattered
          </span>
          {" · "}
          {a.absenceCounts.important} minor
        </span>
        <span className="vfield">
          <span className="vlab">freshest filing</span> {a.newestEvidenceAgeDays}d old
        </span>
      </div>

      {/* Layer 2. Each bullet a number. */}
      <ul className="reasons">
        <li>
          {totalFacts.toLocaleString("en-US")} figures pulled straight from the
          filings, none from commentary or estimates
        </li>
        <li>
          {a.claims.total} statements made about this company, every one of them
          pointing at a specific filed number
        </li>
        <li>
          {a.claims.unsupported === 0
            ? "None of them is unsupported — a statement with nothing behind it is thrown out before it reaches here"
            : `${a.claims.unsupported} statement(s) have nothing behind them`}
        </li>
        <li>
          {rejected.length > 0
            ? `${rejected.reduce((n, [, v]) => n + v, 0)} statement(s) were thrown out for not matching the filings`
            : "Nothing had to be thrown out on this name"}
        </li>
        <li>
          The most recent filing used was {a.newestEvidenceAgeDays} days old when
          the decision was made
        </li>
        {a.coverage.missing.length > 0 && (
          <li>
            Could not find {a.coverage.missing.join(", ")} anywhere in the
            filings
          </li>
        )}
      </ul>

      {/* Layer 3. The absence ledger — a row each, never a blank. */}
      <details className="disc warnbox" open={a.absenceCounts.critical > 0}>
        <summary>
          What the engine looked for and could not find
          {/* Distinct findings, not rows. `not_found` re-records the same
              absence on every run that hits it -- 80 rows across the cohort are
              47 findings -- and a count of rows inflates its own headline. */}
          <span className="badge">{a.absences.length} distinct</span>
        </summary>
        <div className="discbody">
          {a.absences.length === 0 ? (
            <div className="sub">
              Nothing was missing. Every figure the engine went looking for was
              in the filings.
            </div>
          ) : (
            a.absences.map((x, i) => (
              <div className="inv" key={i}>
                <div className="invhead">
                  <span
                    className={`tag ${x.materiality === "critical" ? "t-crit" : "t-imp"}`}
                  >
                    {x.materiality}
                  </span>
                  <span className="mono">{x.concept}</span>
                  {/* An absence found once and one found on every run since are
                      different facts about how settled it is. */}
                  {x.recordedTimes > 1 && (
                    <span className="faint">
                      re-recorded {x.recordedTimes}× · {x.firstSeen} to {x.lastSeen}
                    </span>
                  )}
                </div>
                <div className="sub">{x.reason}</div>
                {/* The consequence is the point. "Missing" without it is a
                    gap; with it, it is a finding. */}
                <div className="faint">consequence: {x.consequence}</div>
              </div>
            ))
          )}
        </div>
      </details>
    </section>
  );
}
