// Free, no-key daily closes from Yahoo Finance's chart endpoint.
//
// This terminal needs no API keys at all. Gold and BTC both come off an
// unauthenticated endpoint, which is why steps 01 and 05 of the deployment
// runbook do not apply here: there is nothing to register and no secret to
// leak.

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

// GC=F is the front-month gold future; GLD and IAU are the ETFs. They correlate
// 0.905 on daily returns with only 14 disagreements above 2pp across 2,759
// shared days, and the large moves are real events rather than roll artifacts.
// GC=F is used here because it is the longer, cleaner series.
//
// barsPerYear is the field that must not be got wrong: gold trades on an
// exchange calendar, BTC never closes.
export const ASSETS = {
  GOLD: { symbol: "GC=F", barsPerYear: 252, label: "Gold · GC=F" },
  BTC: { symbol: "BTC-USD", barsPerYear: 365, label: "Bitcoin · BTC-USD" },
};

export async function getDailyCloses(symbol, range = "11y") {
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}` +
    `?range=${range}&interval=1d`;

  const res = await fetch(url, {
    headers: { "User-Agent": BROWSER_UA },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Yahoo Finance ${symbol}: HTTP ${res.status}`);
  }

  const data = await res.json();
  const result = data.chart?.result?.[0];
  if (!result) {
    throw new Error(
      `Yahoo Finance returned no data for ${symbol}: ` +
        `${data.chart?.error?.description || "unknown error"}`
    );
  }

  const timestamps = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];
  const rows = [];
  for (let i = 0; i < timestamps.length; i++) {
    // Nulls are dropped, never zero-filled. A zero close is a -100% day that
    // never happened, and it would land in a win rate.
    if (closes[i] == null) continue;
    rows.push({
      date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10),
      close: closes[i],
    });
  }

  if (rows.length < 250) {
    throw new Error(
      `Yahoo Finance ${symbol}: only ${rows.length} usable closes, which is not ` +
        `enough for a 200-day average`
    );
  }
  return rows;
}
