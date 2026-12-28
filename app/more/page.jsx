import Link from "next/link";

import Attention from "@/app/components/Attention";
import Backtest from "@/app/components/Backtest";
import CommandBar from "@/app/components/CommandBar";
import Crossover from "@/app/components/Crossover";
import Factors from "@/app/components/Factors";
import IndicatorStudy from "@/app/components/IndicatorStudy";
import Moves from "@/app/components/Moves";
import Overview from "@/app/components/Overview";
import { Earnings, TrackRecord, Watchlist, WhatChanged } from "@/app/components/Panels";
import NightlyHealth from "@/app/components/NightlyHealth";
import SiteHeader from "@/app/components/SiteHeader";
import TopSetups from "@/app/components/TopSetups";
import { getStudies } from "@/lib/cache";
import { deskLists } from "@/lib/marketview";
import { allKeys, bookScorecards, bookSnapshot } from "@/lib/company";
import factors from "@/data/factors.json";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const metadata = { title: "More — MarketView" };

// "More": the full book, one click below the Today terminal. Today's lists
// follow the AI PM desk (lib/marketview.js deskLists, the same call Today uses);
// this page holds the sealed record and the engine's quant panels behind them.
// What moved, what changed, what is due, what has earned an edge -- then the
// sealed decisions, the track record, the filings, and the studies. Every
// ticker is a link to its company page.

const JUMP = [
  ["attention", "Today's changes"], ["glance", "At a glance"], ["moved", "What moved"],
  ["setups", "Top setups"], ["record", "Track record (detail)"], ["backtest", "Backtest"],
  ["changed", "What changed"], ["book", "Watchlist"], ["filings", "Filings"],
  ["crossover", "Gold & Bitcoin study"], ["studies", "Indicator studies"], ["factors", "Published effects"],
];

export default async function Page() {
  const snapshot = bookSnapshot();
  const scorecards = bookScorecards();
  const decisions = snapshot.decisions?.rows || [];
  let assets = [];
  let error = null;
  try {
    assets = await getStudies();
  } catch (err) {
    error = String(err?.message || err);
  }

  return (
    <>
      <SiteHeader current="/more">
        <span className="meta">cohort {snapshot.cohort}</span>
        {/* Two dates, because they answer different questions: when the sealed
            figures were exported, and when this page was rendered. A snapshot
            that cannot say when it was built is a stale page wearing a current
            one's clothes. */}
        <span className="meta">snapshot {snapshot.builtAt.slice(0, 16).replace("T", " ")} UTC</span>
      </SiteHeader>

      <CommandBar securities={allKeys()} context="BOOK" />

      <div className="more-intro">
        <p>
          Everything behind the <Link href="/">Today</Link> page, in full. Today&rsquo;s
          Buy now, Soon and Close lists follow the AI PM desk; this page holds the
          sealed contracts, their grades, the quant panels and the studies. The
          whole stock universe is on <Link href="/screen">the screen</Link>; every
          term is explained in <Link href="/guide">the guide</Link>.
        </p>
        <nav className="jump" aria-label="Sections on this page">
          {JUMP.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
          <Link href="/screen">Screen →</Link>
        </nav>
      </div>

      {/* Silent unless the machine behind the page stopped doing its job. */}
      <NightlyHealth nightly={snapshot.nightly} builtAt={snapshot.builtAt} />

      <Attention snapshot={snapshot} scorecards={scorecards} />

      <main>
        <Overview
          buyNow={deskLists().lists.buy}
          decisions={decisions}
          watch={snapshot.watch?.rows || []}
          track={snapshot.trackRecord?.rows?.[0]}
          changes={snapshot.changes?.rows || []}
          builtAt={snapshot.builtAt}
        />
        <Moves id="moved" panel={snapshot.moves} freshLooks={snapshot.freshLooks} />
        <TopSetups scorecards={scorecards} decisions={decisions} />
        <TrackRecord id="record" panel={snapshot.trackRecord} />
        <Backtest id="backtest" panel={snapshot.backtest} />
        <WhatChanged id="changed" panel={snapshot.changes} />
        <Watchlist id="book" panel={snapshot.watchlist} watch={snapshot.watch} />
        <Earnings id="filings" panel={snapshot.earnings} />
        {error ? (
            <section>
              <h2>Every upstream call failed</h2>
              <div className="unavailable">
                {error}
                <div className="sub" style={{ marginTop: 6 }}>
                  Nothing was cached, so the next request retries. Add{" "}
                  <code>?fresh=1</code> to bypass the cache entirely.
                </div>
              </div>
            </section>
          ) : (
            <>
              <div id="crossover" className="wide anchor-only" aria-hidden="true" />
              {assets.map((study) => <Crossover key={study.asset} study={study} />)}
            </>
          )}
        <IndicatorStudy id="studies" panel={snapshot.indicators} />
        <Factors id="factors" panel={factors} />
      </main>

      <footer>
        The watchlist, track record, backtest, what-changed and earnings panels are a
        <strong> snapshot</strong>: every figure on them was computed and sealed
        on a machine holding the evidence store, before this page existed, and
        this page cannot produce one. Sealed contracts are append-only: a row is
        never edited, and each carries a hash anyone can check. Refusals are rows,
        not gaps. The snapshot is rebuilt every night.
        <br />
        <br />
        The crossover study is live and cached for an hour. Two assets side by side rather than behind tabs: the comparison is the
        point. Every signal figure is shown beside the same figure for
        buy-and-hold, because measured alone the crossover looks respectable and
        measured against inactivity it usually is not. Overlapping windows are
        not independent bets — <code>n</code> and the independent count are shown
        together. Nothing here is an entry rule. Prices from Yahoo Finance, no
        key, cached one hour. Every company: <Link href="/screen">the screen</Link>.
        How it all works: <Link href="/guide">the guide</Link>. The simple view: <Link href="/">Today</Link>.
      </footer>
    </>
  );
}
