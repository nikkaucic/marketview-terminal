# MarketView

**Live:** https://marketview-terminal.vercel.app

MarketView is a research terminal for US large-cap stocks. It answers three
questions each day: what to buy now, what to wait for, and what to close. Each
answer comes with concrete levels (buy-up-to, stop, target) and an honest
track record.

The site renders a nightly export from a separate Python research engine. The
engine seals every call as a hash-stamped contract before the outcome is
known. Calls are then graded against SPY and sector funds. Because a sealed
call can't be edited, the record shown here is the record that was made.

## What's on the site

| Route | What it shows |
| --- | --- |
| `/` | **Today.** Buy now / Soon / Close / Avoid lists, levels drawn on real daily candles, the paper hedge-fund book, and the News & Macro desk (next US release, sealed macro predictions, filtered news). |
| `/record` | Every sealed call, how it has done since, and against which benchmark. |
| `/co/[ticker]` | Full research on one name: verdict, scenarios, fundamentals, technicals, "what would change our mind", data audit, model history, filings. |
| `/more` | Ranked setups, the screen, backtests and indicator studies. |
| `/guide` | Plain-English guide to how lists, levels and grades are decided. |

## Architecture

```
 ┌──────────────────────────── research engine (Python, private) ───────────────────────────┐
 │  SEC filings · Yahoo prices · BLS/BEA/Fed calendars · Kalshi odds · RSS news              │
 │        │                                                                                  │
 │        ▼                                                                                  │
 │  evidence store ──► AI desks (papers · PM · news & macro) ──► sealed contracts (sha256)  │
 │        │                                                        │                         │
 │        └────────────── nightly + intraday export ───────────────┘                         │
 └────────────────────────────────────────┬──────────────────────────────────────────────────┘
                                          │  JSON only: data/*.json, public/screen.json,
                                          │  public/bars/*.json (committed to this repo)
                                          ▼
 ┌──────────────────────────── this repo (Next.js on Vercel) ──────────────────────────────┐
 │  lib/simple.js      decides each list from the latest view + today's price (pure)       │
 │  lib/levels.js      stops, buy-up-to and targets from bars + contract (pure)            │
 │  lib/desks.js       PM / paper-book / news & macro desks (pure)                         │
 │  lib/macro.js       next scheduled US release, shown in ET (pure)                       │
 │  lib/marketview.js  assembles the Today page from the files above (server, read-only)   │
 │  app/               App Router pages, statically rendered on each push                  │
 └──────────────────────────────────────────────────────────────────────────────────────────┘
```

Design choices:

- **Read-only by construction.** The site has no database, no write endpoints
  and no API keys. Everything it shows comes from committed JSON. The only API
  route (`/api/crossover`) reads public Yahoo Finance daily closes for a
  200-day-average study.
- **Display can't change a call.** News, catalysts and macro predictions are
  context only. The lists are decided by `lib/simple.js`, which never reads
  them.
- **Every number has its baseline.** Signal statistics are shown beside
  buy-and-hold, and graded calls beside SPY and their sector fund.
- **AI desks are forward-tracked.** PM, papers and macro desk views are labelled
  as such and graded going forward. They are kept separate from the sealed
  record.

## Tech stack

- **Next.js 16** (App Router, Turbopack) and **React 19**
- **lightweight-charts** for candlestick and level charts
- Plain CSS with design tokens, self-hosted Inter and Geist Mono (no font CDN)
- Tests with Node's built-in `node:test`, no extra framework
- Hosted on **Vercel**, redeployed on every push to `main`

## Local development

```bash
npm ci
npm run dev                         # http://localhost:3000
npm run build && npm run start      # production build
node --test lib/*.test.mjs          # unit tests: lists, levels, desks, macro
```

Node 20+ is recommended. No environment variables are needed.

## Data refresh

The engine writes `data/*.json`, `public/screen.json` and `public/bars/*.json`
and commits them, which triggers a Vercel redeploy. `scripts/fetch-bars.mjs`
re-fetches daily OHLC bars for the names on today's book from Yahoo Finance's
public chart endpoint, which needs no key.

---

Research and education only. This is not investment advice.
