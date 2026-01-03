// src/generateIif.js
import fs from "node:fs";
import path from "node:path";
import { parseCsv } from "./csv.js";
import { validateRow } from "./validateRow.js";
import { loadVendorAliasIndex } from "./vendorAliasIndex.js";

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function makeNameSet(list) {
  return new Set(
    (list || [])
      .map(x => x?.name ?? x?.Name ?? x?.fullName ?? x?.FullName ?? "")
      .map(s => String(s).trim())
      .filter(Boolean)
  );
}

function toSetFromDenylistJson(raw) {
  let arr = [];
  if (Array.isArray(raw)) arr = raw;
  else if (raw && typeof raw === "object") arr = Array.isArray(raw.denied) ? raw.denied : Object.keys(raw);
  return new Set(arr.map(x => String(x).trim()).filter(Boolean));
}

function esc(v) {
  return String(v ?? "").replace(/\t/g, " ").replace(/\r?\n/g, " ").trim();
}

function fmt2(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) throw new Error(`Invalid amount: ${n}`);
  return x.toFixed(2);
}

function timestampLocal() {
  const d = new Date();
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

const ROOT = process.cwd();

// Folder scanned for all CSVs to process
const INPUT_DIR =
  "G:\\My Drive\\stuff to work on\\biz\\Expensify\\exported expenses (from Expensify)\\waiting to be processed";

if (!fs.existsSync(INPUT_DIR)) {
  console.error(`Input directory not found:\n${INPUT_DIR}`);
  process.exit(1);
}

const csvFiles = fs.readdirSync(INPUT_DIR)
  .filter(f => f.toLowerCase().endsWith(".csv"))
  .map(f => path.join(INPUT_DIR, f));

if (csvFiles.length === 0) {
  console.error(`No CSV files found in:\n${INPUT_DIR}`);
  process.exit(1);
}

const LOG_DIR = path.join(ROOT, "output", "logs");
const OUT_DIR = path.join(ROOT, "output", "iif");
const CONFIG_DIR = path.join(ROOT, "config");
fs.mkdirSync(OUT_DIR, { recursive: true });

// ---- Load reference authorities
const classesJson = readJson(path.join(LOG_DIR, "classes.json"));
const vendorsJson = readJson(path.join(LOG_DIR, "vendors.json"));

const refs = {
  classesSet: makeNameSet(classesJson),
  vendorsSet: makeNameSet(vendorsJson),
};

// ---- Load configs
const maps = {
  accountMap: readJson(path.join(CONFIG_DIR, "accountMap.json")),
  classMap: readJson(path.join(CONFIG_DIR, "classMap.json")),
  denylist: toSetFromDenylistJson(readJson(path.join(CONFIG_DIR, "categoryDenylist.json"))),
};

const policy = readJson(path.join(CONFIG_DIR, "postingPolicy.json"));
const aliasIndex = loadVendorAliasIndex(path.join(CONFIG_DIR, "vendor_alias_map.csv"));

// ---- IIF output lines
const lines = [];
lines.push("!TRNS\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tMEMO");
lines.push("!SPL\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tMEMO\tCLASS");
lines.push("!ENDTRNS");

const allIssues = [];
let rowsSeen = 0;
let txnsWritten = 0;

for (const file of csvFiles) {
  const text = fs.readFileSync(file, "utf8");
  const { headers, records } = parseCsv(text);

  // Basic export required headers (Receipt URL column must exist, but can be blank)
  const requiredHeaders = ["Date", "Merchant", "Description", "Category", "Amount", "Tag", "Receipt URL"];
  const missingHeaders = requiredHeaders.filter(h => !headers.includes(h));
  if (missingHeaders.length) {
    console.error(`\nERROR: ${path.basename(file)} is missing required headers: ${missingHeaders.join(", ")}`);
    console.error(`Found headers: ${headers.join(" | ")}`);
    process.exit(1);
  }

  records.forEach((row, idx) => {
    rowsSeen++;
    const rowNum = idx + 2;

    const out = validateRow({ row, rowNum, refs, maps, policy, aliasIndex });
    out.issues.forEach(it => allIssues.push({ file: path.basename(file), ...it }));

    if (!out.normalized) return;

    const t = out.normalized;

    // TRNS amount negative, SPL amount positive (enforced in validateRow)
    lines.push(
      ["TRNS", esc(t.trnsType), esc(t.date), esc(t.sourceAccount), esc(t.vendor), fmt2(t.trnsAmount), esc(t.memo)].join("\t")
    );

    lines.push(
      ["SPL", esc(t.trnsType), esc(t.date), esc(t.expenseAccount), esc(t.customerJob), fmt2(t.splAmount), esc(t.memo), esc(t.qbClass)].join("\t")
    );

    lines.push("ENDTRNS");
    txnsWritten++;
  });
}

const errors = allIssues.filter(x => x.level === "ERROR");
const warnings = allIssues.filter(x => x.level === "WARNING");

console.log(`\nGenerate IIF`);
console.log(`Files: ${csvFiles.length}`);
console.log(`Rows scanned: ${rowsSeen}`);
console.log(`Transactions written: ${txnsWritten}`);
console.log(`Warnings: ${warnings.length}`);
console.log(`Errors: ${errors.length}\n`);

if (warnings.length) {
  console.log("Warnings (first 50):");
  warnings.slice(0, 50).forEach(w => console.log(`  [${w.file} row ${w.rowNum}] ${w.message}`));
  if (warnings.length > 50) console.log(`  ...and ${warnings.length - 50} more\n`);
}

if (errors.length) {
  console.log("Errors (first 50):");
  errors.slice(0, 50).forEach(e => console.log(`  [${e.file} row ${e.rowNum}] ${e.message}`));
  if (errors.length > 50) console.log(`  ...and ${errors.length - 50} more\n`);
  console.log("STOP: fix errors. No IIF will be generated.");
  process.exit(1);
}

const outName = `expensify-${timestampLocal()}.iif`;
const outPath = path.join(OUT_DIR, outName);
fs.writeFileSync(outPath, lines.join("\n") + "\n", "utf8");

console.log(`OK: wrote IIF: ${outPath}`);
process.exit(0);
