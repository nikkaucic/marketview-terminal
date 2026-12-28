import NightlyHealth from "@/app/components/NightlyHealth";
import SiteHeader from "@/app/components/SiteHeader";
import Today from "@/app/components/marketview/Today";
import { marketviewToday } from "@/lib/marketview";

// MarketView, Today: what to buy now, what to watch, what to close.
//
// Every list is decided by lib/simple.js from the LATEST view on each name
// (sealed call or fresh look, whichever is newer) and today's price -- never
// by the sealed verdict alone. lib/marketview.js only adds the levels (lib/levels.js),
// the daily bars and the contract details the detail sheet shows. The rules are
// written out in the Guide under "How the lists are decided".

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const d0 = (iso) => (iso ? `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}` : "—");

export default function TodayPage() {
  const data = marketviewToday();
  const f = data.freshness || {};
  return (
    <>
      <SiteHeader current="/" jump={[["#book", "Book"], ["#lists", "Lists"], ["#news-macro", "News & Macro"]]}>
        <span>{d0(f.pricedOn)} close{data.builtAt ? ` · checked ${d0(data.builtAt)}, ${data.builtAt.slice(11, 16)} UTC` : ""}</span>
      </SiteHeader>
      {/* Silent unless the machine behind the page stopped doing its job. */}
      <NightlyHealth nightly={data.nightly} builtAt={data.builtAt} />
      <Today data={data} />
    </>
  );
}
