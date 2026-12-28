// The screen's columns, views, presets and formatters, in one plain module so
// the screen (a client component) and the company page (server-rendered) show
// the same figures under the same labels with the same rounding. A number
// formatted two ways on two pages is two numbers.

// Twenty columns in one table is a spreadsheet, not a screen. The two groups
// answer different questions -- what kind of business is this, and what is it
// priced at -- so they are two views over the same filtered rows, and the
// identity columns stay in both.
export const BASE = [
  { key: "ticker", label: "ticker", kind: "text", w: 62 },
  { key: "name", label: "company", kind: "name", w: 200 },
  { key: "year", label: "year", kind: "year", w: 74 },
];
export const BUSINESS = [
  { key: "revenue", label: "revenue", kind: "money", w: 96 },
  { key: "revenueGrowth", label: "growth", kind: "pct", w: 70 },
  { key: "revenueCagr3", label: "3y cagr", kind: "pct", w: 70 },
  { key: "grossMargin", label: "gross", kind: "pct", w: 64 },
  { key: "operatingMargin", label: "operating", kind: "pct", w: 74 },
  { key: "netMargin", label: "net", kind: "pct", w: 62 },
  { key: "fcfMargin", label: "fcf margin", kind: "pct", w: 84 },
  { key: "roe", label: "roe", kind: "pct", w: 64 },
  { key: "currentRatio", label: "current", kind: "num", w: 70 },
  { key: "netDebtToFcf", label: "netdebt/fcf", kind: "num", w: 90 },
];
export const VALUATION = [
  { key: "price", label: "price", kind: "price", w: 78 },
  { key: "marketCap", label: "market cap", kind: "money", w: 92 },
  { key: "pe", label: "p/e", kind: "num", w: 62 },
  { key: "ps", label: "p/s", kind: "num", w: 62 },
  { key: "pb", label: "p/b", kind: "num", w: 62 },
  { key: "pfcf", label: "p/fcf", kind: "num", w: 68 },
  { key: "evEbit", label: "ev/ebit", kind: "num", w: 74 },
  { key: "fromHigh", label: "off 52w high", kind: "pct", w: 92 },
];
export const VIEWS = {
  business: { label: "The business", columns: [...BASE, ...BUSINESS], sort: "revenue" },
  valuation: { label: "The price", columns: [...BASE, ...VALUATION], sort: "marketCap" },
};

// Each preset is a claim about what makes a business good, so each carries the
// claim in words. A dropdown of unexplained names teaches nobody anything.
export const PRESETS = [
  {
    id: "all", label: "No preset",
    note: "Every company with a revenue figure in the selected currency.",
    apply: () => ({}),
  },
  {
    id: "compounders", label: "Durable compounders",
    note: "Operating margin above 20%, return on equity above 15%, and free cash flow that is actually positive. Profitable on all three definitions, not just the flattering one.",
    apply: () => ({ minOp: 20, minRoe: 15, minFcf: 0 }),
  },
  {
    id: "cash", label: "Cash generative",
    note: "Free cash flow above 15% of revenue. Accrual profit can be engineered far more easily than cash can.",
    apply: () => ({ minFcf: 15 }),
  },
  {
    id: "growth", label: "Growing fast",
    note: "Three-year revenue CAGR above 20%, measured across a full three years so a single good quarter cannot produce it.",
    apply: () => ({ minCagr: 20 }),
  },
  {
    id: "cheapquality", label: "Quality, not expensive",
    note: "Operating margin above 15% and a price below 20 times earnings. The two halves fight each other, which is the point: quality is easy to find and cheap quality is not. Needs a quote, so companies without one are absent.",
    apply: () => ({ minOp: 15, maxPe: 20 }),
  },
  {
    id: "fortress", label: "Fortress balance sheet",
    note: "Current ratio above 2 and net debt below one year of free cash flow. Companies that would survive their own bad year.",
    apply: () => ({ minCurrent: 2, maxLeverage: 1 }),
  },
];

export const money = (v) => {
  if (v == null) return "—";
  const a = Math.abs(v);
  if (a >= 1e12) return `${(v / 1e12).toFixed(1)}T`;
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(0)}M`;
  return v.toLocaleString("en-US", { maximumFractionDigits: 0 });
};
// Rounding a small negative gives -0, and `(-0).toFixed(1)` is the string
// "-0.0" -- which reads as a data error rather than as the zero it is. Nvidia
// holds fractionally more cash than debt and rendered exactly that.
export const unsignZero = (n) => (Object.is(n, -0) ? 0 : n);
export const pct = (v) => (v == null ? "—" : `${unsignZero(Math.round(v * 100))}%`);
export const num = (v) => (v == null ? "—" : unsignZero(Number(v.toFixed(1))).toFixed(1));
export const price = (v) =>
  v == null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// One formatter for every kind, so a cell on the screen and a value on a
// company page agree to the digit.
export function fmt(kind, v) {
  if (kind === "money") return money(v);
  if (kind === "pct") return pct(v);
  if (kind === "num") return num(v);
  if (kind === "price") return price(v);
  return v == null ? "—" : String(v);
}
