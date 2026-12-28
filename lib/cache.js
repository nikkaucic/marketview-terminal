// Server-side caching for the price fetch.
//
// Eleven years of daily closes for two symbols measured at about a minute
// end-to-end, essentially all network. Uncached, every page load would pay it.
//
// ## The trap this is arranged to avoid
//
// `unstable_cache` stores whatever the function returns, INCLUDING a
// well-formed object describing total failure. One bad minute would then be
// served for the whole hour and look exactly like a permanent outage.
//
// So the study throws when the fetch fails rather than returning an empty
// result. A thrown error is not cached, and the next request retries.

import { unstable_cache } from "next/cache";

import { ASSETS, getDailyCloses } from "@/lib/prices";
import { buildCrossoverStudy } from "@/lib/crossover";

const HOUR = 3600;

async function build(key) {
  const asset = ASSETS[key];
  if (!asset) throw new Error(`Unknown asset ${key}`);
  const rows = await getDailyCloses(asset.symbol);
  return {
    ...buildCrossoverStudy(rows, {
      asset: key,
      barsPerYear: asset.barsPerYear,
    }),
    symbol: asset.symbol,
    label: asset.label,
  };
}

export function getCachedStudy(key) {
  return unstable_cache(() => build(key), ["crossover", key], {
    revalidate: HOUR,
    tags: ["crossover", `crossover:${key}`],
  })();
}

// `fresh` bypasses the cache entirely. Without it a broken panel keeps serving
// a payload that predates whatever fix was just shipped, and there is no way to
// tell the difference from the outside.
export async function getStudies({ fresh = false } = {}) {
  const keys = Object.keys(ASSETS);
  const settled = await Promise.allSettled(
    keys.map((key) => (fresh ? build(key) : getCachedStudy(key)))
  );

  const assets = settled.map((outcome, i) =>
    outcome.status === "fulfilled"
      ? outcome.value
      : // Not filtered out. A failed asset that vanishes is indistinguishable
        // from one that had nothing to report, and this panel has exactly two
        // rows -- losing one silently would halve the page with no sign.
        {
          asset: keys[i],
          label: ASSETS[keys[i]].label,
          symbol: ASSETS[keys[i]].symbol,
          unavailable: true,
          error: String(outcome.reason?.message || outcome.reason),
        }
  );

  // Throw only when EVERY upstream call failed, so a total outage is not cached
  // for an hour as a well-formed empty result.
  if (assets.every((a) => a.unavailable)) {
    throw new Error(assets.map((a) => `${a.asset}: ${a.error}`).join("; "));
  }
  return assets;
}
