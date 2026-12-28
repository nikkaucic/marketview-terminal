// Print today's active book as JSON, for the engine's nightly catalysts step.
//
//   node scripts/export-book.mjs            # from the repository root
//
// lib/simple.js stays the single source of truth for which list a name is in:
// this calls the same classifyBook(snapshot, quotesFromScreen(screen)) the
// page calls, and adds only what the catalyst judge needs to know about each
// name -- its company name, sector, and the critical "what would change the
// call" rules from its sealed contract. It reads the files the nightly pass
// just wrote and writes nothing. Display context never flows back: nothing
// the engine derives from this output can change a list.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { LISTS, classifyBook, quotesFromScreen } from "../lib/simple.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => JSON.parse(readFileSync(path.join(root, p), "utf8"));

const snapshot = read("data/snapshot.json");
const screen = read("public/screen.json");
const book = classifyBook(snapshot, quotesFromScreen(screen));
const decisions = Object.fromEntries((snapshot.decisions?.rows || []).map((d) => [d.ticker, d]));

const rows = [];
for (const list of LISTS) {
  for (const r of book.lists[list] || []) {
    const dec = decisions[r.ticker];
    rows.push({
      ticker: r.ticker,
      list,
      name: r.name || null,
      sector: dec?.benchmarks?.sectorLabel || null,
      rules: (dec?.invalidations || [])
        .filter((v) => v.materiality === "critical" && v.description)
        .map((v) => v.description),
    });
  }
}

process.stdout.write(JSON.stringify({ asOf: book.asOf, counts: book.counts, rows }) + "\n");
