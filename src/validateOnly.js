// src/validateOnly.js
import fs from "node:fs";
import path from "node:path";
import { parseCsv } from "./csv.js";
import { validateRow } from "./validateRow.js";
import { loadVendorAliasIndex } from "./vendorAliasIndex.js";

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function toSetFromDenylistJson(raw) {
  // Accepts:
  // 1) ["Benefits", "Car"]
  // 2) { "Benefits": true, "Car": true }
  // 3) { "denied": ["Benefits", "Car"] }
  let arr = [];

  if (Array.isArray(raw)) {
    arr = raw;
  } else if (raw && typeof raw === "object") {
    if (Array.isArray(raw.denied)) arr = raw.denied;
    else arr = Object.keys(raw);
  }

  return new Set(arr.map(x => String(x).trim()).filter(Boolean));
}

function makeNameSet(list) {
  return new Set(
    (list || [])
      .map(x => x?.name ?? x?.Name ?? x?.fullName ?? x?.FullName ?? "")
      .map(s => String(s).trim())
      .filter(Boolean)
  );
}

const ROOT = process.cwd();

// ---- Input folder: process all CSVs found here
const INPUT_DIR =
  "G:\\My Drive\\stuff to work on\\biz\\Expensify\\exported expenses (from Expensify)\\waiting to be processed";

if (!fs.existsSync(INPUT_DIR)) {
  console.error(`Input directory not found:\n${INPUT_DIR}`);
  process.exit(1);
}

const files = fs
  .readdirSync(INPUT_DIR)
  .filter(f => f.toLowerCase().endsWith(".csv"))
  .map(f => path.join(INPUT_DIR, f));

if (files.length === 0) {
  console.error(`No CSV files found in:\n${INPUT_DIR}`);
  process.exit(1);
}

const QB_REF_DIR = path.join(ROOT, "src", "QB reference files");
const CONFIG_DIR = path.join(ROOT, "config");

// ---- Load QuickBooks reference authorities
const classesJson = readJson(path.join(QB_REF_DIR, "classes.json"));
const vendorsJson = readJson(path.join(QB_REF_DIR, "vendors.json"));

const refs = {
  classesSet: makeNameSet(classesJson),
  vendorsSet: makeNameSet(vendorsJson),
};

// ---- Load mapping + policy configs
const maps = {
  accountMap: readJson(path.join(CONFIG_DIR, "accountMap.json")),
  classMap: readJson(path.join(CONFIG_DIR, "classMap.json")),
  denylist: toSetFromDenylistJson(readJson(path.join(CONFIG_DIR, "categoryDenylist.json"))),
};

// ---- Phase 6.5: Split directive class (do NOT add to classMap.json on disk) ----
// Expensify will send the class as "Rentals:Split to Rentals".
// Validation previously rejected this because it wasn't in classMap.json.
// We allow it in-memory by mapping it to a sentinel token and allowing that token as a "known" class.
const SPLIT_SRC_CLASS = "Rentals:Split to Rentals";
const SPLIT_SENTINEL_CLASS = "__SPLIT_TO_RENTALS__";
maps.classMap[SPLIT_SRC_CLASS] = SPLIT_SENTINEL_CLASS;
refs.classesSet.add(SPLIT_SENTINEL_CLASS);

const policy = readJson(path.join(CONFIG_DIR, "postingPolicy.json"));
const aliasIndex = loadVendorAliasIndex(path.join(CONFIG_DIR, "vendor_alias_map.csv"));

// ---- Validate all CSVs
const allIssues = [];
let rowsSeen = 0;

for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const { headers, records } = parseCsv(text);

  // Header sanity check (ensures it's the expected Expensify export)
  const requiredHeaders = [
    "Date",
    "Merchant",
    "Description",
    "Category",
    "Amount",
    "Tag",
    "Receipt URL",
  ];

  const missingHeaders = requiredHeaders.filter(h => !headers.includes(h));
  if (missingHeaders.length) {
    console.error(`\nERROR: ${path.basename(file)} is missing required headers: ${missingHeaders.join(", ")}`);
    console.error(`Found headers: ${headers.join(" | ")}`);
    process.exit(1);
  }

  records.forEach((row, idx) => {
    rowsSeen++;
    const rowNum = idx + 2; // header row is 1
    const { issues } = validateRow({ row, rowNum, refs, maps, policy, aliasIndex });
    issues.forEach(it => allIssues.push({ file: path.basename(file), ...it }));
  });
}

const errors = allIssues.filter(x => x.level === "ERROR");
const warnings = allIssues.filter(x => x.level === "WARNING");

console.log(`\nValidating csv file for warnings and errors.  No IIF will be generated until Errors are zero.`);
console.log(`Files: ${files.length}`);
console.log(`Rows scanned: ${rowsSeen}`);
console.log(`Warnings: ${warnings.length}`);
console.log(`Errors: ${errors.length}\n`);

if (warnings.length) {
  console.log("Warnings (first 50):");
  warnings.slice(0, 50).forEach(w => {
    console.log(`  [${w.file} row ${w.rowNum}] ${w.message}`);
  });
  if (warnings.length > 50) console.log(`  ...and ${warnings.length - 50} more\n`);
}

if (errors.length) {
  console.log("Errors (first 50):");
  errors.slice(0, 50).forEach(e => {
    console.log(`  [${e.file} row ${e.rowNum}] ${e.message}`);
  });
  if (errors.length > 50) console.log(`  ...and ${errors.length - 50} more\n`);
  console.log("STOP: fix errors. No IIF will be generated.");
  process.exit(1);
}

console.log("\nZero errors found.  To generate IIF run 'npm run generate:iif -- --label myLabelName'.\n");
process.exit(0);
