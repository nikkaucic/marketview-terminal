import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// The social preview card (Open Graph + Twitter), 1200x630, light only.
// Served by app/opengraph-image.tsx and app/twitter-image.tsx.
//
// Rendered at BUILD time: nothing here reads a request, so Next prerenders it
// once per deploy, and every nightly data commit (which redeploys) refreshes
// the figures. Every read is defensive: a missing or malformed data file drops
// to a plain static card rather than failing `next build`. The card never
// shows a figure the site itself does not already show.
//
// Fonts are Inter static WOFF cuts in app/fonts/og (Satori cannot read the
// site's variable WOFF2); if they cannot be read, next/og's bundled font is
// used instead.

export const OG_ALT =
  "MarketView: what to buy now, what to wait for, what to close. An AI PM desk's calls on a quant-screened core book.";
export const OG_SIZE = { width: 1200, height: 630 };

const INK = "#1A1917";
const DIM = "#5F5B55";
const FAINT = "#8A867F";
const LINE = "#E6E4E0";
const ACCENT = "#2747C9";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Literal, statically scoped paths, so the bundler's file tracer stays inside
// data/ and app/fonts/og/ instead of tracing the whole project.
const DATA_DIR = join(process.cwd(), "data");
const FONT_DIR = join(process.cwd(), "app", "fonts", "og");

function readJson(file: string): any {
  try {
    return JSON.parse(readFileSync(join(DATA_DIR, file), "utf8"));
  } catch {
    return null;
  }
}

function niceDate(iso: unknown, withYear = false): string | null {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const m = MONTHS[Number(iso.slice(5, 7)) - 1];
  if (!m) return null;
  return `${m} ${Number(iso.slice(8, 10))}${withYear ? `, ${iso.slice(0, 4)}` : ""}`;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}%`;

type Metric = { label: string; value: string; caption: string };

export function ogMetrics(): { metrics: Metric[]; asOf: string | null } {
  const brief = readJson("fund_brief.json");
  const book = readJson("paper_book.json");
  const snap = readJson("snapshot.json");
  const metrics: Metric[] = [];

  const tickers = brief?.tickers && typeof brief.tickers === "object" ? Object.keys(brief.tickers).length : 0;
  if (tickers > 0) metrics.push({ label: "Core book", value: String(tickers), caption: "quant-screened names" });

  const c = brief?.counts;
  if (c && [c.BUY, c.SOON, c.CLOSE].every((x) => num(x) !== null)) {
    metrics.push({ label: "Today's lists", value: `${c.BUY} · ${c.SOON} · ${c.CLOSE}`, caption: "Buy · Soon · Close" });
  }

  const tr = num(book?.total_return_pct);
  const spy = num(book?.spy_return_pct);
  if (tr !== null) {
    metrics.push({
      label: "Paper book",
      value: signed(tr),
      caption: spy !== null ? `vs SPY ${signed(spy)} · simulated` : "simulated",
    });
  }

  const rec = Array.isArray(snap?.trackRecord?.rows) ? snap.trackRecord.rows[0] : null;
  const cases = num(rec?.cases);
  if (cases !== null && cases > 0) {
    const since = niceDate(rec?.started, true);
    metrics.push({ label: "Sealed calls", value: String(cases), caption: since ? `since ${since}` : "never edited" });
  }

  const asOf = niceDate(book?.as_of) || niceDate(snap?.asOf);
  return { metrics: metrics.slice(0, 4), asOf };
}

function loadFonts() {
  const fonts: { name: string; data: Buffer; weight: 400 | 500 | 600; style: "normal" }[] = [];
  for (const weight of [400, 500, 600] as const) {
    try {
      const data = readFileSync(join(FONT_DIR, `inter-latin-${weight}-normal.woff`));
      fonts.push({ name: "Inter", data, weight, style: "normal" });
    } catch {
      // Fall back to next/og's bundled font for this weight.
    }
  }
  return fonts;
}

function Mark({ px }: { px: number }) {
  return (
    <svg width={px} height={px} viewBox="0 0 18 18">
      <rect x="0.5" y="0.5" width="17" height="17" rx="5" fill={ACCENT} />
      <path d="M5 11.5 L7.6 8.6 L9.6 10.4 L13 6.5" fill="none" stroke="#FFFFFF" strokeWidth="1.6"
            strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function renderCard() {
  const { metrics, asOf } = ogMetrics();
  const fonts = loadFonts();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column",
          justifyContent: "space-between", padding: "56px 64px",
          backgroundColor: "#FFFFFF",
          backgroundImage:
            "radial-gradient(circle at 88% 0%, rgba(39,71,201,0.10), rgba(255,255,255,0) 52%)",
          fontFamily: fonts.length ? "Inter" : undefined, color: INK,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Mark px={52} />
            <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: -0.6 }}>MarketView</div>
          </div>
          <div
            style={{
              display: "flex", alignItems: "center", gap: 10, fontSize: 19, fontWeight: 500, color: DIM,
              border: `1px solid ${LINE}`, borderRadius: 999, padding: "8px 18px", backgroundColor: "#FFFFFF",
            }}
          >
            <div style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: ACCENT }} />
            {asOf ? `Data to ${asOf} close` : "Research terminal"}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ fontSize: 58, fontWeight: 600, letterSpacing: -1.8, lineHeight: 1.08, maxWidth: 980 }}>
            What to buy now, what to wait for, what to close.
          </div>
          <div style={{ fontSize: 25, fontWeight: 400, color: DIM, lineHeight: 1.35, maxWidth: 1000 }}>
            An AI PM desk&apos;s calls on a quant-screened core book, with the levels, a paper book and a
            sealed record behind every call.
          </div>
        </div>

        {metrics.length > 0 ? (
          <div style={{ display: "flex", gap: 16 }}>
            {metrics.map((m) => (
              <div
                key={m.label}
                style={{
                  flex: 1, display: "flex", flexDirection: "column", gap: 4, padding: "18px 22px",
                  border: `1px solid ${LINE}`, borderRadius: 16, backgroundColor: "#FAFAF9",
                }}
              >
                <div style={{ fontSize: 17, fontWeight: 500, color: FAINT, letterSpacing: 0.2 }}>{m.label}</div>
                <div style={{ fontSize: 38, fontWeight: 600, letterSpacing: -1, color: INK }}>{m.value}</div>
                <div style={{ fontSize: 16, color: DIM }}>{m.caption}</div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 22, color: DIM }}>
            Buy · Soon · Close lists, a simulated paper book and a sealed track record.
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 17, color: FAINT }}>
          <div style={{ display: "flex" }}>marketview-terminal.vercel.app</div>
          <div style={{ display: "flex" }}>Research, not investment advice</div>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: fonts.length ? fonts : undefined },
  );
}

