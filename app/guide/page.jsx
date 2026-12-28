import Link from "next/link";
import SiteHeader from "@/app/components/SiteHeader";

import snapshot from "@/data/snapshot.json";
import scorecards from "@/data/scorecards.json";
import screen from "@/public/screen.json";
import { deskLists } from "@/lib/marketview";
import { callHistory, todayBook } from "@/lib/company";
import { MIN_RR } from "@/lib/levels";
import { HOLD_NIGHTS, P_BEAT_SECTOR, RANGE_HIGH, RANGE_LOW, TARGET_BOUND, STALE_LOOK_DAYS, niceDate } from "@/lib/simple";

export const metadata = {
  title: "How it works — MarketView",
};

// Read at request time, so "in N days" counts from today rather than from
// whenever the page was built.
export const dynamic = "force-dynamic";

// The guide, in plain language. Written for someone who has never opened the
// site: every term is explained the first time it is used, and every count is
// read from the same files the pages use rather than typed in. The main page
// learned that the hard way: "screen 4,844 filers" went stale the first time
// the universe was reingested.

function live() {
  const rows = snapshot.decisions?.rows || [];
  const count = (v) => rows.filter((r) => r.decision === v).length;
  const track = snapshot.trackRecord?.rows?.[0] || {};
  const tests = snapshot.indicators?.rows || [];
  const cards = (scorecards.cards || []).filter((c) => !c.refused);
  const group = (g) => cards.filter((c) => (c.group || "reference") === g).length;
  const has = (kind) => cards.filter((c) => (c.components || []).some((x) => x.kind === kind));
  const screenRows = screen.rows || [];
  const daysUntil = (iso) =>
    Math.ceil((Date.parse(`${iso}T00:00:00Z`) - Date.now()) / 864e5);
  return {
    total: rows.length,
    buy: count("BUY"),
    wait: count("WAIT"),
    avoid: count("AVOID"),
    refused: (snapshot.watchlist?.rows || []).filter((r) => r.decision === "REFUSED" || r.refused).length,
    nextDue: track.nextDue
      ? { ...track.nextDue, inDays: daysUntil(track.nextDue.date) }
      : null,
    nextEngines: track.nextDueEngines || [],
    started: track.started,
    tests: tests.length,
    // Split by direction. "Survives the luck correction" means reliably
    // different from holding, not better: every survivor on 2026-09-11 was
    // reliably *worse*, and a bare count of 15 read as "half of them work".
    beatHold: tests.filter((t) => t.survives && (t.liftPp ?? 0) > 0).length,
    worseThanHold: tests.filter((t) => t.survives && (t.liftPp ?? 0) < 0).length,
    moved: (snapshot.moves?.rows || []).filter((m) => m.notable).map((m) => m.ticker),
    looks: (snapshot.freshLooks?.rows || []).length,
    builtAt: snapshot.builtAt,
    ko: rows.find((r) => r.ticker === "KO"),
    // The scorecards: how many assets are scored, how many have earned a
    // point, and which carry positioning or sentiment rows.
    assets: cards.length,
    reference: group("reference"),
    sealedAssets: group("watchlist"),
    sectors: group("sector"),
    earned: cards.filter((c) => c.counted > 0).length,
    positioned: has("positioning").map((c) => c.asset),
    sentiment: has("sentiment").map((c) => c.asset),
    // The screen.
    companies: screen.companies || screenRows.length,
    withCap: screenRows.filter((r) => r.marketCap != null).length,
    adrOnScreen: screenRows.filter((r) => r.depositaryRatio).length,
    adrRatios: screen.adrRatiosOnFile,
    adrRefused: screen.adrRefused,
  };
}

const money = (v) =>
  v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = (v) => (v == null ? "—" : v.toLocaleString("en-US"));
const usd = (v) => (v == null ? "—" : `$${Math.round(v).toLocaleString("en-US")}`);
/** Percent-unit figure (2.47 = 2.47%) with sign. */
const pp = (v) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}%`);

function indicatorLine({ tests, beatHold, worseThanHold }) {
  if (!tests) return "";
  if (beatHold === 0 && worseThanHold > 0)
    return `Of ${tests} indicator tests, none beats simply holding once luck is ` +
      `allowed for. The ${worseThanHold} that pass the luck test are all ` +
      `reliably worse than holding.`;
  if (beatHold > 0)
    return `Of ${tests} indicator tests, ${beatHold} ${beatHold === 1 ? "beats" : "beat"} ` +
      `simply holding even after the luck correction, and ${worseThanHold} ` +
      `${worseThanHold === 1 ? "is" : "are"} reliably worse.`;
  return `Of ${tests} indicator tests, none is reliably different from simply ` +
    `holding once luck is allowed for.`;
}

// The one recurring device: a short box that says the same thing in one or
// two sentences, for a reader who wants the gist before the detail.
function Short({ children }) {
  return (
    <div className="short">
      <b>In short</b>
      {children}
    </div>
  );
}

function V({ v }) {
  return <span className={`verdict v-${(v || "none").toLowerCase()}`}>{v}</span>;
}

// The real order of apps/cli/daily.py. `weekly` marks the two steps that run
// every night but only do real work when SEC has published a new archive.
const NIGHTLY = [
  ["backup", "copies the whole record somewhere safe, before anything else"],
  ["prices", "fetches share prices, keeping only sessions that have closed"],
  ["marks", "grades any decision whose grading day has come"],
  ["crossover cache", "refreshes the gold and Bitcoin study"],
  ["fresh look", "asks the analysts again about any big mover"],
  ["archive", "checks whether SEC has published a new bulk file", true],
  ["universe", "reads that file into the store", true],
  ["snapshot", "exports everything the site shows"],
  ["quotes", "prices every listed company for the screen"],
  ["screen", "rebuilds the screen"],
  ["positioning", "fetches the weekly futures positioning report and the crypto sentiment index"],
  ["scorecards", "rebuilds the scorecard for every asset on the book"],
  ["context", "refreshes the macro calendar and the cited catalysts"],
  ["bars", "fetches the daily bars the charts and levels read"],
  ["AI desks", "runs the News & Macro, Papers and PM desks: seals and grades macro calls, reads new filings, makes the PM calls"],
  ["paper book", "marks the simulated fund and trades it on the new PM calls"],
  ["publish", "pushes the new site live"],
];

// The desks behind the Today page (the engine's core/desks; data/fund_brief.json,
// paper_book.json, news_macro.json).
const DESKS = [
  ["PM desk", "Makes today's call",
   "Weighs the filings brief, valuation, price trend, news and a fixed composite score for each name, and calls it BUY, SOON, CLOSE or AVOID. The lists follow it. Forward-tracked: graded going forward, not yet a proven record."],
  ["Papers desk", "Reads the filings",
   "Writes a short brief from each company's SEC filings: what changed, and the risks. Shown under Papers & filings."],
  ["News & Macro desk", "Seals macro calls",
   "Reads the live sources, seals a prediction before each major US release, and grades it after the print."],
  ["Paper book", "Trades the calls",
   "A simulated fund that sizes positions, sets stops and marks its P&L against SPY. Pretend money only."],
];

// The analysts who write a sealed contract.
const TEAM = [
  ["Fundamentals", "Reads the filings",
   "Reads what the company filed with the SEC: revenue, cash, debt, margins. Nothing from news, nothing from forecasts."],
  ["Challenger", "Argues the other side",
   "Its only job is to ask what goes wrong, so the bad case is written down and cannot be skipped."],
  ["Risk", "Sets the size",
   "Decides how much of the portfolio the idea may take, so that even the bad case cannot do much damage."],
  ["CIO", "Makes the call",
   "Hears all three and decides: BUY, WAIT or AVOID. Then writes down what would prove the decision wrong."],
];

// Every panel on the site, in the order it appears. `where` is the place;
// `what` says what it shows; `why` says what it is for.
const MAP = [
  ["Today", "the home page",
   "One sentence on the whole book, then the paper hedge fund strip (NAV, return, return against SPY, cash, positions) and the lists: Buy now, Soon and Close, with Avoid and No clear call folded below. Each row has the company, one line on why, the price now and the levels that matter. Pick a row and the desk pane shows its chart, levels, the PM desk's call, the papers brief, the technical structure, catalysts and the sealed contract. Below the lists, the News & Macro desk: sealed macro predictions and the news feed.",
   "The answer in ten seconds. How the lists are decided is spelled out above."],
  ["Record", "its own page, /record",
   "Every sealed call in one sortable table: when it was made, what it said, the price then and now, the move, how it did against the S&P 500 on its latest graded window, each grade so far, and where the name sits today.",
   "The history of every call, kept exactly as sealed."],
  ["More", "its own page, /more",
   "Every dense panel that used to be the home page, unchanged and in the same order: the panels below, from Attention to the four published effects. The screen and the gold and Bitcoin study are reachable from there.",
   "Nothing was deleted to make the front page simple. It moved one click down."],
  ["Command bar", "under the header on More and on every company page",
   "Press / and type a ticker. KO opens Coca-Cola's page. KO AUDIT jumps to its data audit. TRACK on its own jumps to the track record on More.",
   "The fastest way to any company."],
  ["Attention", "the opening band of More",
   "Four tiles: what moved, what changed on the record, when the next grades land, and how many assets carry a rule that has ever beaten holding.",
   "The sealed decisions change twice a month. These four things change every day."],
  ["At a glance", "first panel on More",
   "Big tiles: how many companies were judged, which are a buy now (the same list as Today), which are closest to worth buying, and when the next grading happens.",
   "The summary, before any tables."],
  ["What moved", "second on More",
   "Which sealed companies moved a lot this week, and what the analysts said when they were asked again. That second opinion is called a fresh look.",
   "A big move is worth a second opinion. The original sealed decision never changes."],
  ["Top setups", "third",
   "Every asset on the book, ranked. The tested score comes first, then how the rules read today, with the analysts' verdict beside each sealed name.",
   "The leaderboard. Today no asset has earned a score, so the list is ordered by readings, and it says so."],
  ["Track record", "fourth",
   "Every sealed decision and the dates it will be graded. Until the first grades land, the panel says plainly that it proves nothing yet.",
   "The report card. No grades yet, so no claims yet."],
  ["How the formula would have done", "fifth, after the track record",
   "The arithmetic part of a decision, with no analysts in it, replayed on every cohort company's past annual filings and each April, seeing only what was public that day. One row per case, refusals counted, each graded against the sector fund and the market over the following year. A test of whether the formula's gap predicted the next year was written down before it was run, with its seed and its thresholds; its result appears here once, when it has been run, and until then the panel says so. The sector fund for each company is the one its present-day industry code points to, and the panel says so.",
   "Every company here still trades and was chosen in 2026, which flatters a BUY and punishes an AVOID. So only a failed BUY or a successful AVOID is a finding, and the ranking tests, which mix the two, cannot say which way their bias runs."],
  ["What changed since the decisions were sealed", "sixth",
   "For each company: what would have to happen for the answer to change, and whether it has happened.",
   "Each decision came with an 'I am wrong if' clause. This checks the clause."],
  ["Watchlist", "seventh, the sealed book",
   "Every company the analysts have looked at, including the ones they refused, with the price it was sealed at and how far the price has moved since.",
   "The whole book, refusals included."],
  ["Results filed recently", "eighth",
   "Which companies filed new results in the last four weeks.",
   "New filings are the one thing that can change a fundamental view."],
  ["Gold & Bitcoin: does the 200-day rule work?", "ninth",
   "Tests one famous rule, buy when the price crosses above its 200-day average, and always shows it next to simply holding. This part is live and refreshes hourly.",
   "Five of the six ways of using the rule lose to holding, and most signals reverse within three months. The panel exists to show that."],
  ["Do the popular indicators work?", "after the gold and Bitcoin study",
   "Tests popular price signals over many years against simply holding, then corrects for luck. Test thirty things and a few will look good by accident.",
   "Checks whether any rule still beats holding once accidents are allowed for."],
  ["Four published effects", "last on More",
   "Four effects research has found across thousands of companies: profitable companies, earnings backed by cash, companies shrinking their share count, and stocks that have been rising. Every month since 2012, every listed company is ranked on each one, and the panel shows whether that ranking predicted the next month's returns. The rules were written down and committed before any price was fetched.",
   "The search for a signal that works, done where signals actually show up: across thousands of companies, not a few dozen. Every company in it is still listed today, so a positive is a finding about survivors, and a negative proves little."],
  ["Company page", "click any ticker, or type it in the bar",
   "Opens with a plain answer: the list the engine puts the name on, why, the price now, the price that matters and the date of the view. Then everything about it, in the order a decision is made: the verdict and why, what the price is doing, the fundamentals and what the market pays, who is positioned, what would change the analysts' mind, how good the data is, when the call is graded, and the filings.",
   "One page per company, so nothing has to be hunted for across panels."],
  ["Verdict", "first section of a company page",
   "The decision in one line, the reasons, the three stories with the bad one always visible, the position size, and what would prove it wrong.",
   "The full report, with the bad news in plain sight rather than behind a click."],
  ["Price", "second section",
   "Each price rule's reading today, next to what following that rule has been worth on this asset's own history. A rule counts toward the score only if it beat holding.",
   "A signal is shown beside its track record, never on its own."],
  ["Positioning", "third section, where the asset has it",
   "For the S&P 500, gold and Bitcoin: how large speculators are positioned in the futures market, from the weekly CFTC report. For Bitcoin, the crypto Fear & Greed index too.",
   "Shown with two dates, what the report covers and when it became public, and never counted until a rule for it has been tested."],
  ["Data audit", "on every company page, or TICKER AUDIT in the bar",
   "Which numbers behind a decision can be trusted, which are missing, and what the gaps cost.",
   "A decision is only as good as its inputs, so the inputs are graded too."],
  ["Model history", "on a company page after Grading, or TICKER HISTORY in the bar",
   "For each of the company's past annual filings and each April, what the formula alone would have said that day, using only what was public then, and what the shares then did over the following year next to the sector fund and the market. A return measured without dividends on both sides, or not measurable at all, is marked as such. The analysts' sealed decision sits in the same list as a marker. A company with no rows says so in one line.",
   "Shows whether the formula's answer for this company is steady from year to year. Steady is not the same as right, and the section says which it is measuring."],
  ["Screen", "its own page, /screen, linked from More",
   "Every listed company that files with the SEC, filterable. Two views, the business and the price, and ready-made filters such as Durable compounders or Quality, not expensive.",
   "Where new ideas come from."],
];

const BUILT = [
  ["Taught it to read every company",
   "The store went from 57 companies to about 17,000 and 16.7 million facts, read from SEC's bulk file."],
  ["Built the screen",
   "Every listed company on one page, with a market value on most of them."],
  ["Taught it foreign filings",
   "Companies that report under international rules (IFRS), in other currencies, ones that have left the market, and real share counts. SAP, Novo Nordisk and Spotify now show up properly."],
  ["Put it on a nightly schedule",
   "The steps below run every night and publish the site when they finish."],
  ["Stopped false alarms",
   "Four 'something is wrong' escalations turned out to be wrong themselves. Now there are none."],
  ["Stopped paying twice for one answer",
   "A stock that fell once used to be re-read every night, about 1,500 paid calls a year for one answer. Now it is re-read only when something new happens."],
  ["Put prices next to percentages",
   "The page shows the actual price to watch, and the 'must fall below' level now means something instead of sitting just under today's price."],
  ["Added fresh looks",
   "When a sealed stock moves a lot, the analysts are asked again. It is an opinion only and never touches the sealed record."],
  ["Pointed the analysts at the screen",
   "They can study companies the screen finds, not only the fixed list. Those answers are kept out of the record, because a filter picked them."],
  ["Fixed the Disney case",
   "One absurd bad story used to block the whole analysis. Now an absurd story is capped, and if capping makes two stories identical the page says exactly why."],
  ["Fixed how the three stories are made",
   "Growth used to be measured between two single years, so one odd year could set a ten-year forecast. Now it compares three-year averages. Extreme stories fell from 14 to 3 across the sealed companies. Decisions sealed before the change keep the old method, because sealed means sealed."],
  ["Made the nightly log honest",
   "It used to say 'nothing moved' when three stocks had, and to warn about stranded grades every night when there were none."],
  ["Checked whether the analysts are just pessimists",
   "Most verdicts are AVOID, so we tested it. The fair value the model assigns sits at about each company's own long-run median valuation. The market today sits well above that. The pessimism is a view about price, not a bug."],
  ["Stopped grading on mid-session prices",
   "Three days of prices had been fetched while the market was still open. They were replaced under a second source, the grader now reads closing prices only, and a price for a session that has not closed is never stored."],
  ["Gave foreign listings their real market value",
   "A foreign share listed in New York often stands for several home shares. The ratio for 50 companies is on file from their own filings, so their market value is right, and a listing without a ratio shows a blank instead of a wrong number."],
  ["Added positioning and sentiment",
   "The weekly futures positioning report for the S&P 500, gold and Bitcoin, and the crypto Fear & Greed index. Each is stored with the day it became public, shown on the company page, and never counted until a rule for it has been tested."],
  ["Scored every asset, then tested the score",
   "A scorecard for the S&P 500, Apple, gold and Bitcoin, then for every sealed name and sector fund. It reads the way a popular scoring service reads, but a rule only counts if following it beat holding on that asset's own history."],
  ["Redesigned the site around the company page",
   "Four pages instead of a dozen panels: the book, a page per company, the screen and this guide. Nothing was dropped; each figure moved to the page where its evidence sits."],
  ["Added the AI desks",
   "A papers desk that reads filings, a News & Macro desk that seals predictions before US releases, and a PM desk whose calls now drive the Buy, Soon and Close lists. Labelled forward-tracked until they have a graded record."],
  ["Steadied the PM calls",
   "The model could flip a call between two runs on the same evidence. Now a call changes only on a material trigger, and otherwise the previous call is held."],
  ["Opened a paper hedge fund",
   "A simulated book that trades the PM desk's calls with sized positions and stops, and is marked against SPY."],
  ["Wired in free live sources",
   "SEC filings and insider trades, institutional news feeds, Kalshi's market odds, the official US statistics agencies and a curated X wire, all at no cost."],
];

const GLOSSARY = [
  ["Outside model range", "The model's middle value for the company is more than twice today's price or under half of it, or one of its values sits on the model's own limit. Treat that value as a rough guess. It is shown beside the label, not instead of it."],
  ["Chance baseline", "What a hit rate would be by luck alone for the same mix of calls. Because most stocks trail their sector, it is about 57% for avoids and 43% for buys, not 50%."],
  ["Sealed", "Final. A sealed decision or macro prediction gets a fingerprint (a SHA-256 hash), and changing a single letter would break it. Sealed rows are only ever added, never edited."],
  ["PM desk", "The AI portfolio manager whose calls (BUY, SOON, CLOSE, AVOID) decide the Buy now, Soon, Close and Avoid lists. Forward-tracked: graded going forward."],
  ["Material trigger", "What it takes for a PM call to change: a new filing, a big move in the price or the composite score, a stop breached, or the price crossing its 200-day average. Without one, the previous call is held."],
  ["Stop", "A price under which a position is reviewed. Long-only, and always strictly below the current price."],
  ["Trend regime", "Whether the price is above or below its 200-day average. Shown as context beside the call; it is not the call and never a stop."],
  ["Paper book", "The simulated hedge fund: $100,000 of pretend money at the start, trading the PM desk's calls. Not real money."],
  ["Kalshi", "A regulated US prediction market. Its public odds on a release are the benchmark the macro desk's predictions are compared with."],
  ["Brier score", "How far a probability forecast was from what happened; lower is better. The macro desk's score is shown against Kalshi's on the same question."],
  ["Contract", "One sealed decision: the verdict, the price, the three stories, the position size, and what would prove it wrong."],
  ["Cohort", "One batch of companies judged the same way. The main one is picked in an order fixed in advance, so nobody can choose favourites."],
  ["Conviction", "How sure the analysts are, 0 to 100. It takes 40 to act. Sure is not the same as positive: very sure it is expensive is still AVOID."],
  ["Bear / base / bull", "The bad, middle and good stories. Each is built from how the company's cash actually grew in the past, not guessed."],
  ["Free cash flow", "The cash a business has left after paying to keep itself running. The three stories are about this number."],
  ["DCF", "Discounted cash flow. Add up the cash each story says the company will earn, and work out what that is worth today, since money now is worth more than money in ten years."],
  ["Mark", "A grade: did the decision beat simply holding? Given at 30 days, 90 days, 6 months, 1 year and 3 years."],
  ["Refused", "An honest 'I cannot answer this'. It appears as its own row, never as a blank."],
  ["Point-in-time", "Every fact remembers the day it was learned, so a past decision can only use what was knowable then."],
  ["Buy-and-hold", "Doing nothing clever: buy and wait. Every rule on the site is measured against it, because a rule that loses to waiting is not a rule."],
  ["Fresh look", "Asking the analysts again after a big price move. An opinion, never part of the record."],
  ["Reading", "What a price rule says today, such as 'above the 200-day average'. A fact about the price, not a forecast."],
  ["Tested score", "How many of an asset's rules have beaten holding on that asset's own history, after the luck correction. Readings alone earn nothing."],
  ["Luck correction", "Test thirty rules and a few will look good by chance. The correction (Holm's method) raises the bar so that chance results do not pass."],
  ["Independent periods", "Signals that overlap in time are one observation, not many. A rule with 200 signals over 12 years has about 12 independent tests, and the page says so."],
  ["Positioning", "Who holds the futures contracts, from the weekly CFTC report. 'Leveraged funds net short' means hedge funds, as a group, are betting on a fall."],
  ["Depositary ratio", "How many home-market shares one New York listing stands for. Without it, a foreign company's market value cannot be computed honestly."],
  ["Close", "The last price of a trading session. Grades use closes only, because a price taken mid-session is a different number from the one in the record books."],
];

const RULES = [
  "It never changes a sealed decision. Not even to fix a mistake. A mistake gets a note beside it instead.",
  "It never looks at the future. A decision only sees what was knowable on its date.",
  "It never seals a new investment contract on its own. Adding to that record needs you.",
  "It never shows a percentage without saying how many observations are behind it.",
  "It never measures a rule alone. 'What if you had just held?' is always next to it.",
  "It refuses rather than invents. 'I do not know' is a real answer here.",
  "It stores a second source rather than editing the first. When a number was wrong, both versions stay, and the page says which one it is using.",
];

export default function Guide() {
  const n = live();
  const { freshness: fresh, stability } = todayBook();
  // The lists exactly as Today shows them: the PM desk's calls when
  // data/fund_brief.json is present, else the engine's (lib/marketview.js).
  const desk = deskLists();
  const { counts, lists } = desk;
  const pmDrives = desk.source === "pm";
  const buys = lists.buy.map((r) => r.ticker);
  const book = desk.book;
  const mt = desk.macroTrack;
  const st = desk.stability;
  const core = desk.covered || n.total;
  const { summary: rec } = callHistory();
  const flagged = Object.values(lists).flat().filter((r) => r.outsideRange).map((r) => r.ticker).sort();
  const ko = n.ko;
  const koScen = ko?.scenarios || [];

  return (
    <>
      <SiteHeader current="/guide">
        <span className="meta">how it works, in plain words</span>
      </SiteHeader>

      <main className="guide">
        <section>
          <div className="gbody hero">
            <p className="gtitle">
              A quant screen reads {int(n.companies)} US-listed companies. About{" "}
              {core} of them make up a core book, and an AI PM desk makes the
              call on each one every day. Then MarketView keeps score.
            </p>
            <p className="sub">
              Around that sit a paper hedge fund that trades the calls with
              simulated money, a macro desk that seals its predictions before
              each major US data release, and a record of sealed contracts that
              is only ever added to, never edited.
            </p>
            <Short>
              The screen finds the companies. The PM desk makes the call.
              Anything that can be graded is written down first and graded
              later, so nothing can be quietly changed in between.
            </Short>
          </div>
        </section>

        <section>
          <h2>Right now</h2>
          <div className="gbody">
            <div className="tiles">
              <div className="tile">
                <div className="tile-label">companies screened</div>
                <div className="tile-value">{int(n.companies)}</div>
                <div className="tile-note">US-listed, filing with the SEC</div>
              </div>
              <div className="tile">
                <div className="tile-label">core book</div>
                <div className="tile-value">{core}</div>
                <div className="tile-note">{pmDrives ? "names the PM desk covers" : "names on the Today lists"}</div>
              </div>
              <div className="tile">
                <div className="tile-label">buy now</div>
                <div className="tile-value good">{buys.join(", ") || "none"}</div>
                <div className="tile-note">{pmDrives ? "the PM desk's calls" : "the engine's latest view"} — see <a href="#lists">how the lists are decided</a></div>
              </div>
              <div className="tile">
                <div className="tile-label">paper book</div>
                <div className="tile-value">{book ? usd(book.nav) : "—"}</div>
                <div className="tile-note">
                  {book
                    ? `simulated, from ${usd(book.startingNav)} · ${pp(book.totalReturn)} vs SPY ${pp(book.spyReturn)}`
                    : "not opened yet"}
                </div>
              </div>
            </div>
            <p className="sub">
              The sealed record: {n.total} contracts since {n.started || "—"},
              sealed as {n.buy} BUY, {n.wait} WAIT and {n.avoid} AVOID
              {n.refused ? `, with ${n.refused} refused` : ""}.{" "}
              {n.nextDue
                ? `The next ${n.nextDue.count === 1 ? "grade lands" : `${n.nextDue.count} grades land`} on ${n.nextDue.date}, in ${n.nextDue.inDays} days.`
                : "No grade is scheduled."}{" "}
              Mostly AVOID and WAIT: the analysts think most big, well-known
              companies cost more than the cash they are likely to earn. The
              grades will tell.
            </p>
            {n.nextEngines.length === 1 && n.nextEngines[0].agents === "fundamentals" && (
              <p className="sub">
                Worth knowing: all {n.nextEngines[0].count} decisions graded
                first were made by the {n.nextEngines[0].agents} analyst alone,
                before the other three joined. The More page says so on its tile.
              </p>
            )}
            <p className="sub">
              Beside the sealed book, {n.assets} assets carry a scorecard:{" "}
              {n.reference} reference assets (an index, a stock, a metal, a
              cryptocurrency), {n.sealedAssets} sealed names and {n.sectors}{" "}
              sector funds.{" "}
              {n.earned === 0
                ? "None has a rule that beats holding on its own history yet."
                : `${n.earned} carry at least one rule that beats holding on its own history.`}
            </p>
            <p className="faint">
              Figures from the snapshot built {n.builtAt?.slice(0, 16).replace("T", " ")} UTC.
            </p>
          </div>
        </section>

        <section id="how">
          <h2>How it fits together</h2>
          <div className="gbody">
            <ol className="steps">
              <li>
                <div><b>Screen.</b> A quant screen covers every US-listed company
                that files with the SEC, {int(n.companies)} today, from its filings
                and prices. It is where new names come from.</div>
              </li>
              <li>
                <div><b>Core book.</b> About {core} names are covered in depth:
                filings read, levels worked out, and a call every day.</div>
              </li>
              <li>
                <div><b>PM desk.</b> An AI portfolio manager weighs each name&rsquo;s
                filings brief, valuation, price trend, news and the engine&rsquo;s
                view, and makes the call. The <Link href="/">Today</Link> lists
                follow it. Its calls are labelled forward-tracked and graded going
                forward.</div>
              </li>
              <li>
                <div><b>Paper book.</b> A simulated hedge fund trades those calls,
                with sized positions, stops and a P&amp;L against SPY. Not real
                money.</div>
              </li>
              <li>
                <div><b>Macro desk.</b> Before each major US release it seals a
                prediction; after the print it is graded against the official
                number and compared with Kalshi&rsquo;s market odds.</div>
              </li>
              <li>
                <div><b>Sealed record.</b> Investment contracts, each with a hash,
                in an append-only record: rows are added, never edited, so the
                track record can be checked by anyone.</div>
              </li>
            </ol>
            <p className="sub">
              The sources are all free: SEC EDGAR (8-K filings and Form 4 insider
              trades), Bloomberg, FT and PR Newswire news feeds, Kalshi&rsquo;s
              public odds, the BLS, BEA and New York Fed releases, and a curated
              X wire.
            </p>
            <Short>
              Screen, then a core book, then the PM desk&rsquo;s call. The paper
              book trades it, the macro desk makes its own sealed calls, and the
              record keeps every sealed contract exactly as written.
            </Short>
          </div>
        </section>

        <section id="lists">
          <h2>How the lists are decided</h2>
          <div className="gbody">
            <p>
              Every name gets exactly one place on the <Link href="/">Today</Link> page:
              Buy now, Soon or Close, or, folded below them, Avoid or No clear call.
            </p>
            <p>
              <b>The PM desk makes the call.</b> Every night, and twice more on weekdays, it gives every name in
              the core book one call: BUY goes to Buy now, SOON (wait for a better
              price) to Soon, CLOSE to Close, AVOID to Avoid. A name it has not
              called stays where the engine put it. The calls are labelled
              forward-tracked and graded going forward. The sealed record is not
              touched: every row keeps the engine&rsquo;s list and reason beside the
              PM&rsquo;s, and a row the PM moved shows both.
              {pmDrives
                ? <> Right now the lists follow the PM desk&rsquo;s run from {desk.pmAt ? niceDate(desk.pmAt, fresh.asOf?.slice(0, 4)) : "the latest run"}.</>
                : <> Right now there is no PM desk run in this build, so the lists follow the engine&rsquo;s rules below.</>}
            </p>
            <p>
              <b>A call holds until something material changes.</b> The desk does
              not start from scratch each night. A call changes only on a material
              trigger: a new filing, a big move in the price or in the composite
              score, a stop breached, or the price crossing its 200-day average.
              Otherwise the previous call is held, so a list does not flip on
              noise.
              {st && <> In the latest run {st.confirmed ?? 0} calls were confirmed, {st.changed ?? 0} changed on a trigger, {st.new ?? 0} were new, and {st.held_back ?? 0} proposed changes were held back for want of one.</>}
            </p>
            <p>
              <b>Levels.</b> Stops are long-only and always sit strictly below the
              current price: the nearest swing low less half an ATR, or 2.5 ATR
              under the price when there is none. They are review levels, not
              automatic sells. Buy up to is the highest price that still gives{" "}
              {MIN_RR} to 1 between stop and target. The 200-day moving average is
              shown separately as the trend regime, above or below: it is context
              for the call, never the call itself and never a stop.
            </p>
            <h3 id="engine" className="anchor">The engine&rsquo;s view underneath</h3>
            <p>
              Beside every PM call sits the engine&rsquo;s own placement, worked out
              by one tested function, <code>lib/simple.js</code>, from the latest
              view on each name and today&rsquo;s price. A name can have a sealed
              call (made once, never changed) and later fresh looks (the analysts
              asked again after a big price move); the latest view is whichever is
              newest, and a fresh look that gave no verdict does not count. The
              sealed call stays on the <Link href="/record">Record</Link> page
              exactly as it was made. The engine&rsquo;s rules, in order:
            </p>
            <ol className="grules">
              <li><b>Buy now</b>: the latest view says buy, and the price now is still below the base-case value (the middle of the three stories in the sealed call). A name with a buy view but no value on record counts only if its price is no higher than when the buy was said, and is marked as an opinion, not on the record.</li>
              <li><b>Close</b> (sell or exit): we said buy before, by a sealed call or a fresh look, and the latest view now says something else (avoid, wait or take no action). Also any buy whose price has reached or passed its base-case value, because the expected gain is used up.</li>
              <li><b>Avoid</b>: the latest view says avoid. Where the engine has worked out a price at which the name becomes worth a fresh look, it is shown as &ldquo;worth a look below&rdquo;.</li>
              <li><b>Soon</b> (wait for a lower price): the latest view says wait, and there is a buy-below price for it. Shown with how far the price has to fall. If the price is already under it, the row says so: a fresh look is due before acting.</li>
              <li><b>No clear call</b>: everything else. A wait with no buy-below price because the case is too uncertain to act on at any price (conviction under 40 of 100), or because no sensible price could be worked out; a fresh look that said take no action; a name the analysts declined to judge; or a look that never returned a verdict.</li>
            </ol>
            <p>
              <b>Dates.</b> Every row shows the date of the view behind it, and
              whether it came from a sealed call or a fresh look. Prices are from
              the latest close in the record. When fresh looks have not
              succeeded for more than {STALE_LOOK_DAYS} days, the page says so at the top,
              because a list built on old opinions should look old.
              {fresh.newestFreshLook && <> Right now the newest successful fresh look is from {niceDate(fresh.newestFreshLook, fresh.asOf?.slice(0, 4))}.</>}
            </p>
            <h3 id="range" className="anchor">Outside the model&rsquo;s range</h3>
            <p>
              The model works out a value for each company (the base case). When
              that value is more than {RANGE_HIGH}{" "}times today&rsquo;s price, or less than
              half of it ({RANGE_LOW}x), the name is marked <b>Outside model range</b>. It is
              also marked when any of its three values sits on the model&rsquo;s own
              limit: the engine never lets a value go above {TARGET_BOUND}{" "}times the price
              or below a quarter of it, so a value sitting exactly on that limit is the
              limit talking, not the company.
            </p>
            <p>
              Why: a review of the model&rsquo;s past values found they are least
              reliable exactly here. Looking back over 11 years, where a value was
              this far from the price, it beat the simple guess &ldquo;the price stays
              the same&rdquo; only about one time in nine, a year later.
            </p>
            <p>
              What it changes: the mark sits <b>beside</b> the label; it does not move
              the name to another list. Treat a marked name&rsquo;s value as a rough
              guess and check it before acting. Whether a marked name should lose its
              label altogether is left until the model&rsquo;s fixes have been tested.
              {flagged.length > 0 && <> Marked today: {flagged.join(", ")}.</>}
            </p>
            <h3 id="context" className="anchor">Macro line and context bullets</h3>
            <p>
              When a major US release (a Fed decision, CPI, the jobs report, Core PCE, GDP,
              and a few others) is less than 48 hours away, one quiet line above the
              headline says when, in US Eastern time (ET); on every other day there is no line at all.
              A name&rsquo;s detail sheet can show up to three short, dated context bullets,
              each linked to its source (FT, Yahoo Finance, SEC filings, Kalshi), chosen by an
              AI filter and removed when they expire. Neither line nor bullets change a call,
              a list or a level: they are context beside the label, like the range mark above.
            </p>
            <h3 id="steady" className="anchor">Five nights before an engine label changes</h3>
            <p>
              The engine has its own steadiness rule, separate from the PM
              desk&rsquo;s. Every night it re-checks each name. A name sitting near the
              line between two labels can flip back and forth on tiny price moves; in
              82 nights the labels changed 147 times, almost all from 7 names near a
              line. So the rule here is: once the site shows a name&rsquo;s nightly
              label, a different label replaces it only after it has held for{" "}
              {HOLD_NIGHTS}{" "}nights in a row. Until then the row says the change is
              pending (&ldquo;avoid for 3 of {HOLD_NIGHTS}{" "}nights&rdquo;).
            </p>
            <p className="sub">
              {stability.active
                ? <>In force now for {stability.namesCovered} names, from {stability.nights} nights of the nightly record.</>
                : <>Not in force yet. The rule is built and tested, but the file the engine
                  exports for this site does not carry the nightly record yet, so labels
                  still come from the sealed call or the newest fresh look. It switches on
                  by itself once that record arrives with {HOLD_NIGHTS}{" "}or more nights.</>}
            </p>
            <p className="sub">
              Today: {counts.buy} on Buy now, {counts.wait} on Soon,{" "}
              {counts.sell} on Close, {counts.avoid} on Avoid, {counts.unclear} with no clear call.
              {flagged.length > 0 && <> {flagged.length} of them outside the model&rsquo;s range.</>}
            </p>
            <Short>
              The PM desk makes the call and the lists follow it. A call only
              changes when something material happens. Stops always sit under
              the price, and the 200-day average is the trend, not the call. The
              engine&rsquo;s own view stays beside every row, and the sealed
              record is never touched.
            </Short>
          </div>
        </section>

        <section id="paper-book">
          <h2>The paper book</h2>
          <div className="gbody">
            <p>
              A simulated hedge fund that trades the PM desk&rsquo;s calls, so the
              calls carry a profit or loss and not just a label. It started with{" "}
              {usd(book?.startingNav ?? 100000)} of pretend money. It sizes each
              position, sets a stop under the price, and marks the whole book
              against SPY. The strip at the top of <Link href="/">Today</Link> shows
              NAV, return, return against SPY, cash and the open positions; a
              name&rsquo;s desk pane shows its position when it has one.
            </p>
            {book && (
              <p className="sub">
                Now: NAV {usd(book.nav)}, {pp(book.totalReturn)} against SPY{" "}
                {pp(book.spyReturn)}, {book.positions.length} open positions
                {book.closed ? `, ${book.closed} closed` : ""}.
              </p>
            )}
            <Short>
              Simulated money only. Nothing in the paper book is a real trade,
              and nothing on the site is investment advice.
            </Short>
          </div>
        </section>

        <section id="macro">
          <h2>Macro predictions</h2>
          <div className="gbody">
            <p>
              Before a major US release (CPI, the jobs report, Core PCE, GDP and
              others), the macro desk writes down its prediction and seals it with
              a hash, so it cannot be edited once the number is out. After the
              print it is graded against the official release from the BLS, the
              BEA or the New York Fed, and compared with what Kalshi&rsquo;s market
              odds said beforehand. The News &amp; Macro desk on Today shows each
              upcoming event with the consensus, the previous figure, Kalshi&rsquo;s
              odds and the fund&rsquo;s prediction.
            </p>
            <p className="sub">
              {mt && mt.total
                ? <>So far {mt.total} sealed, {mt.graded} graded, {mt.correct} right
                  {mt.brier != null && <>; Brier score minus Kalshi&rsquo;s {mt.brier.toFixed(3)} (below zero means the desk beat the market odds)</>}.
                  {" "}{mt.graded < 30 ? "Far too few to prove anything yet." : ""}</>
                : "No macro prediction has been sealed yet."}
            </p>
            <Short>
              Predict first, seal it, then check it against the official number
              and against the betting market.
            </Short>
          </div>
        </section>

        <section>
          <h2>The desks</h2>
          <div className="gbody">
            <div className="team">
              {DESKS.map(([name, role, what]) => (
                <div className="rolecard" key={name}>
                  <h3>{name}</h3>
                  <div className="role">{role}</div>
                  <p>{what}</p>
                </div>
              ))}
            </div>
            <p className="sub">
              The sealed contracts have their own team of four AI analysts:
            </p>
            <div className="team">
              {TEAM.map(([name, role, what]) => (
                <div className="rolecard" key={name}>
                  <h3>{name}</h3>
                  <div className="role">{role}</div>
                  <p>{what}</p>
                </div>
              ))}
            </div>
            <Short>
              The PM desk makes today&rsquo;s call, the papers desk reads the
              filings, the macro desk seals its predictions, and the paper book
              trades the calls. For a sealed contract, one analyst reads the
              company, one argues against it, one decides how much to risk, and
              one makes the call.
            </Short>
          </div>
        </section>

        <section>
          <h2>How a sealed contract gets made</h2>
          <div className="gbody">
            <ol className="steps">
              <li>
                <div>                <b>Read the filings.</b> Every number comes from what the
                company filed with the SEC, stamped with the day it became
                public. A decision can never use information from after its date.</div>
              </li>
              <li>
                <div>                <b>Tell three stories.</b> A bad one (bear), a middle one (base)
                and a good one (bull). Each comes from how the company's cash
                actually grew in the past: the worst stretch, the typical one,
                a good one. Not from anybody's guess.</div>
              </li>
              <li>
                <div>                <b>Put a price on each story.</b> Add up the cash each story
                says the company will earn over the years, and work out what
                that is worth today.</div>
              </li>
              <li>
                <div>                <b>Say how sure.</b> Conviction, 0 to 100. Below 40, nothing
                happens. Being sure is separate from being positive.</div>
              </li>
              <li>
                <div>                <b>Size the position.</b> Never more than 8% of the portfolio,
                and small enough that even the bad story costs at most 1.5% of it.</div>
              </li>
              <li>
                <div>                <b>Write down what would prove it wrong.</b> Real, checkable
                things, such as 'free cash flow below $5.4 billion next year'.
                Not a feeling, and not just 'the price dropped'.</div>
              </li>
              <li>
                <div>                <b>Seal it.</b> The whole thing gets a fingerprint. From here on
                it can be read, graded and annotated, never edited.</div>
              </li>
            </ol>
            <Short>
              Read the numbers. Imagine the company doing badly, normally and
              well. Price each case. Say how sure you are, how much to risk,
              and what would make you wrong. Then lock it.
            </Short>
          </div>
        </section>

        {ko && (
          <section>
            <h2>A real one: Coca-Cola</h2>
            <div className="gbody">
              <p>
                <V v={ko.decision} /> &nbsp;conviction <b>{ko.conviction}</b>
                {ko.convictionBand ? ` (${ko.convictionBand})` : ""} &nbsp;·&nbsp;
                sealed at <b>{money(ko.entryPrice)}</b> on {ko.decisionDate || ko.asOfDate}
              </p>
              <table className="gtable">
                <thead>
                  <tr><th>story</th><th>price it implies</th><th>chance</th><th>vs. the price</th></tr>
                </thead>
                <tbody>
                  {koScen.map((s) => (
                    <tr key={s.name}>
                      <td>{s.name}</td>
                      <td>{money(s.targetPrice)}</td>
                      <td>{Math.round(s.probability * 100)}%</td>
                      <td>{ko.entryPrice ? `${(s.targetPrice / ko.entryPrice).toFixed(2)}×` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {ko.implausibleTargets?.[0] && (
                <p className="warnline">⚠ {ko.implausibleTargets[0]}</p>
              )}
              {ko.invalidations?.[0]?.threshold && (
                <p className="sub">
                  What would prove it wrong: <i>{ko.invalidations[0].threshold}</i>
                </p>
              )}
              <Short>
                The analysts said: a fine business, but the price is far above
                what its cash is likely to be worth, and they were fairly sure.
                Look at the bad story, though: {money(koScen[0]?.targetPrice)} for
                a company trading at {money(ko.entryPrice)}. That is not
                believable, and the card says so on its face instead of hiding
                it. The way stories are built was fixed on 10 September 2026
                for every later decision. This one stays exactly as sealed.
              </Short>
            </div>
          </section>
        )}

        <section>
          <h2>The four sealed answers</h2>
          <div className="gbody">
            <div className="answers">
              <div><V v="BUY" /><p>Worth owning at this price, and sure enough to act.</p></div>
              <div><V v="WAIT" /><p>Could be good, but not at this price, or not sure enough yet.</p></div>
              <div><V v="AVOID" /><p>Costs more than it is likely to be worth.</p></div>
              <div><V v="REFUSED" /><p>'I cannot honestly answer this.' Shown as its own row, never as a blank.</p></div>
            </div>
            <p className="sub">
              These are the sealed contract&rsquo;s answers. The PM desk&rsquo;s
              daily calls use their own four words, BUY, SOON, CLOSE and AVOID,
              which map onto the Today lists.
            </p>
            <Short>
              Yes. Not yet. No. And 'I do not know', which is allowed, and
              much better than pretending.
            </Short>
          </div>
        </section>

        <section>
          <h2>The grades</h2>
          <div className="gbody">
            <p>
              Every sealed decision is graded five times: after 30 days, 90
              days, 6 months, 1 year and 3 years. Each grade asks one question.
              Did the decision beat simply holding the market, and holding its
              own sector, over the same time?
            </p>
            <p>
              New companies are added two at a time, every two weeks, in an
              order fixed in advance. Sealing thirty in one afternoon would
              mostly measure what the market did that week, not whether the
              analysts are any good. Spreading them out is what makes the
              grades mean something.
            </p>
            <p>
              The PM desk&rsquo;s calls are kept apart from these grades. They are
              labelled forward-tracked until they have a graded record of their own.
            </p>
            <p>
              A grade is worked out from closing prices only. A price taken
              while the market is still open is a different number from the
              one in the record books, so one is never stored as the other.
            </p>
            <p id="chance" className="anchor">
              <b>The bar to beat is not 50%.</b> Most single stocks trail their
              sector fund, so an avoid is right about {Math.round((1 - P_BEAT_SECTOR) * 100)}% of the
              time by luck alone and a buy about {Math.round(P_BEAT_SECTOR * 100)}%. The{" "}
              <Link href="/record#chance">Record</Link> page puts the hit rate next to
              what luck alone would score on the same mix of checks
              {rec.chance != null && <> ({(rec.chance * 100).toFixed(1)}% today, because the checks are mostly avoids)</>}.
              It also shows each group of calls against the S&amp;P 500 and the
              sector funds since the day the call was made. That is an extra view,
              not one of the five grades.
            </p>
            <p className="sub">
              {rec.judged
                ? <>So far {rec.marksScored ?? rec.judged} checks are done and {rec.judged} of them graded a buy or an avoid: {rec.right} right ({Math.round(rec.hitRate * 100)}%), against {rec.chance != null ? `${(rec.chance * 100).toFixed(1)}%` : "—"} for luck alone. They fall on only {rec.independentDates || "a few"} separate dates, so this proves nothing yet either way.</>
                : n.nextDue
                  ? `Nothing has been graded yet. The first ${n.nextDue.count} grades land on ${n.nextDue.date}.`
                  : "Nothing has been graded yet."}
              {n.nextDue && rec.judged ? <> Next grade: {n.nextDue.date}.</> : null}
            </p>
            <Short>
              The decisions are locked. On set days we open one and check. To
              count as skill, the calls have to beat what luck alone would score,
              and over many more separate dates than we have so far.
            </Short>
          </div>
        </section>

        <section>
          <h2>What is on the site, in order</h2>
          <div className="gbody">
            <ol className="gmap">
              {MAP.map(([name, where, what, why]) => (
                <li key={name}>
                  <div className="gname">
                    {name}
                    <span>{where}</span>
                  </div>
                  <div>
                    <p>{what}</p>
                    <p className="gwhy"><b>why</b> {why}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="sub">
              {n.moved.length > 0
                ? `Moving a lot this week: ${n.moved.join(", ")}. `
                : "Nothing sealed is moving a lot this week. "}
              {n.looks} fresh looks recorded so far. {indicatorLine(n)}
            </p>
            <p className="sub">
              Positioning rows are on {n.positioned.join(", ") || "no asset"};
              the sentiment row is on {n.sentiment.join(", ") || "no asset"}.
              The screen holds {int(n.companies)} companies with a revenue
              figure, {int(n.withCap)} of them with a market value.{" "}
              {n.adrOnScreen} foreign listings have a depositary ratio on file
              {n.adrRefused ? `, and ${int(n.adrRefused)} without one show a blank market value rather than a wrong one` : ""}.
            </p>
          </div>
        </section>

        <section>
          <h2>Every night, after the close</h2>
          <div className="gbody">
            <div className="flow" role="list">
              {NIGHTLY.map(([step, what, weekly], i) => (
                <span key={step} className="flowitem" role="listitem">
                  <span className={`chip${weekly ? " weekly" : ""}`} title={what}>{step}</span>
                  {i < NIGHTLY.length - 1 && <span className="arrow" aria-hidden="true">→</span>}
                </span>
              ))}
            </div>
            <dl className="gloss compact">
              {NIGHTLY.map(([step, what, weekly]) => (
                <div key={step}>
                  <dt>{step}</dt>
                  <dd>{what}{weekly ? ". Runs nightly, does real work about once a week" : ""}</dd>
                </div>
              ))}
            </dl>
            <p className="sub">
              On weekdays two shorter refreshes also run, before the open (about
              08:45 ET, after the 08:30 data releases) and after it (about 10:15 ET):
              they update news, macro and Kalshi, grade new prints, re-run the PM
              desk and mark the paper book.
            </p>
            <p className="sub">
              The nightly pass is scheduled for 22:10 and needs the machine awake and
              online. If it is asleep, the pass runs the next time it wakes.
              If one step fails, the others still run, and only files that
              were actually rebuilt get published. It never seals a new
              investment contract by itself. That always needs you.
            </p>
            <Short>
              Every night the same chores, in the same order: back up, fetch
              prices, grade what is due, check the big movers, rebuild every
              page, run the desks, mark the paper book, publish. If one chore
              fails, the rest still happen.
            </Short>
          </div>
        </section>

        <section>
          <h2>What we built, in the order we built it</h2>
          <div className="gbody">
            <ol className="built">
              {BUILT.map(([title, what]) => (
                <li key={title}>
                  <div><b>{title}.</b> {what}</div>
                </li>
              ))}
            </ol>
            <Short>
              We taught it to read every company, gave it a screen to search,
              a nightly routine, more kinds of data, a score that has to earn
              its points, a page per company, and then the AI desks, a paper
              fund and free live sources.
            </Short>
          </div>
        </section>

        <section>
          <h2>The rules it never breaks</h2>
          <div className="gbody">
            <ul className="grules">
              {RULES.map((r) => <li key={r}>{r}</li>)}
            </ul>
            <Short>
              No changing a locked decision. No looking at tomorrow. No
              percentage without saying how many times it was measured. And
              every rule is measured against doing nothing.
            </Short>
          </div>
        </section>

        <section>
          <h2>Words used on the site</h2>
          <div className="gbody">
            <dl className="gloss">
              {GLOSSARY.map(([term, meaning]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{meaning}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <footer>
        This page explains; it does not decide anything. Every figure on it is
        read from the same files the other pages use. <Link href="/">Back to Today</Link>.
      </footer>
    </>
  );
}
