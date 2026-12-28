import Link from "next/link";

import RecordTable from "@/app/components/RecordTable";
import SiteHeader from "@/app/components/SiteHeader";
import { ChanceCheck, RecordGlance, SinceTheCall } from "@/app/components/Simple";
import { callHistory, todayBook } from "@/lib/company";
import { niceDate } from "@/lib/simple";

export const metadata = { title: "Record — MarketView" };

// Every call the terminal has sealed, and how it played out. The sealed
// verdict is a historical fact and is shown as sealed; "Now" is today's list
// from the same rules as the Today page.

export default function RecordPage() {
  const { rows, summary } = callHistory();
  const { asOf, freshness } = todayBook();
  const year = asOf?.slice(0, 4);

  return (
    <>
      <SiteHeader current="/record" />
      <main className="simple">
        <section className="today-head">
          <p className="kicker mono">Record</p>
          <h1 className="headline">Every call, and how it played out.</h1>
          <p className="fresh">
            {summary.calls} calls sealed since {niceDate(summary.started, year)}.
            Prices from the {niceDate(freshness.pricedOn, year)} close. <span className="desk-only">Click a
            column to sort.</span><span className="phone-only">Use the controls below to sort.</span>
          </p>
        </section>

        <RecordGlance s={summary} year={year} link={false} />
        <ChanceCheck s={summary} />
        <SinceTheCall s={summary} year={year} />

        <section className="list">
          <RecordTable rows={rows} year={year} />
          <dl className="legend">
            <div><dt>Call</dt><dd>What was sealed on the day. It never changes.</dd></div>
            <div><dt>Move</dt><dd>Price now against price then. Green when it went the way the call wanted (up for a buy, down for an avoid). A wait makes no claim, so it is not coloured.</dd></div>
            <div><dt>vs S&amp;P</dt><dd>Since the call: the stock&rsquo;s price change minus the S&amp;P 500 fund&rsquo;s (SPY) over the same days, in percentage points. Coloured the same way as Move: green for a buy that got ahead, or an avoid that fell behind. Price only, dividends not counted.</dd></div>
            <div><dt>vs sector</dt><dd>The same, against the company&rsquo;s own sector fund (the one its grades use, such as XLK for technology).</dd></div>
            <div><dt>Graded</dt><dd>The checks done so far, at 30 and 90 days: ✓ right, ✗ wrong. A buy is right if it beat its sector fund, an avoid if it lagged it. More checks come at 6 months, 1 year and 3 years.</dd></div>
            <div><dt>Now</dt><dd>Where the name sits on the <Link href="/">Today</Link> page, from its latest view. &ldquo;Outside model range&rdquo; means its value is too far from the price to trust (<Link href="/guide#range">why</Link>); {summary.outsideRangeNow} of the {summary.calls} are marked today.</dd></div>
          </dl>
          <p className="list-blurb">
            The full grading schedule and every mark&rsquo;s detail are on{" "}
            <Link href="/more#record">More → Track record</Link>; fresh looks are
            on each company page.
          </p>
        </section>
      </main>
      <footer>
        Every figure here was computed and sealed by the engine; this page only
        reads it.
      </footer>
    </>
  );
}
