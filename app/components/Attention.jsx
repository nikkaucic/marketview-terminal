import Link from "next/link";

// The opening band of the book: what changed since yesterday. The sealed
// decisions change twice a month; these four things change daily, and a
// page that leads with them is one worth opening tomorrow.

function T({ symbol }) {
  return <Link href={`/co/${symbol}`} className="tick">{symbol}</Link>;
}

export default function Attention({ snapshot, scorecards }) {
  const moves = (snapshot.moves?.rows || []).filter((m) => m.notable);
  const pricedOn = snapshot.moves?.rows?.[0]?.pricedOn;
  const filed = (snapshot.earnings?.rows || []).filter(
    (e) => e.last_report && !/no periodic report/i.test(e.last_report));
  const triggers = (snapshot.changes?.rows || []).filter((c) => /TRIGGER/.test(c.what || ""));
  const filings = (snapshot.changes?.rows || []).filter((c) => /filed since seal/.test(c.what || ""));
  const track = snapshot.trackRecord?.rows?.[0] || {};
  const due = track.nextDue;
  const singleAgent = (track.nextDueEngines || []).length === 1 ? track.nextDueEngines[0] : null;
  const cards = (scorecards?.cards || []).filter((c) => !c.refused);
  const positioning = cards
    .map((c) => ({ asset: c.asset, row: (c.components || []).find((x) => x.kind === "positioning") }))
    .filter((x) => x.row?.detail?.reportDate);
  const latestReport = positioning.map((x) => x.row.detail.reportDate).sort().at(-1);
  const knowable = positioning.map((x) => x.row.detail.releaseDate).sort().at(-1);
  const earned = cards.filter((c) => c.counted > 0);

  return (
    <div className="attention" id="attention">
      <div className="att">
        <div className="tile-label">moved</div>
        <div className="att-value">{moves.length}</div>
        <div className="att-note">
          {moves.length
            ? <>of {snapshot.moves?.rows?.length} sealed names up or down enough to mention, priced to {pricedOn}: {moves.map((m, i) => <span key={m.ticker}>{i ? ", " : ""}<T symbol={m.ticker} /></span>)}</>
            : <>nothing up or down 4% in a day, 8% in a week, or 10% since its thesis. Quiet is a result.</>}
        </div>
      </div>
      <div className="att">
        <div className="tile-label">changed on the record</div>
        <div className="att-value">{triggers.length + filings.length}</div>
        <div className="att-note">
          {triggers.length ? <>{triggers.length} price trigger{triggers.length === 1 ? "" : "s"} reached · </> : null}
          {filings.length ? <>{filings.length} filed since sealing · </> : null}
          {filed.length ? <>{filed.length} with results in the last four weeks</> : <>no results filed in the last four weeks</>}
          {" "}— <a href="#changed">what changed</a>
        </div>
      </div>
      <div className="att">
        <div className="tile-label">next grades</div>
        <div className="att-value">{due ? due.date.slice(5) : "—"}</div>
        <div className="att-note">
          {due ? <>{due.count} call{due.count === 1 ? "" : "s"} scored in {due.inDays} days</> : "nothing scheduled"}
          {singleAgent && <> · <span className="warn">all {singleAgent.count} by the {singleAgent.agents} analyst alone</span></>}
          {" "}— <a href="#record">track record</a>
        </div>
      </div>
      <div className="att">
        <div className="tile-label">edges earned</div>
        <div className="att-value">{earned.length}<span className="vsub">/{cards.length}</span></div>
        <div className="att-note">
          {earned.length
            ? <>{earned.map((c) => c.asset).join(", ")} carry a rule that beat holding on their own history</>
            : <>no asset on the book has a rule that beat holding on its own history</>}
          {latestReport && <> · positioning as of {latestReport}, knowable from {knowable}</>}
          {" "}— <a href="#setups">top setups</a>
        </div>
      </div>
    </div>
  );
}
