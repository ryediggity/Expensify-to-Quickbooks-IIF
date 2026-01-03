import fs from "fs";
import path from "path";

const COA_PATH = path.join("output", "logs", "coa.json");
const MAP_PATH = path.join("config", "accountMap.json");

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function norm(s) {
  return (s ?? "").toString().trim();
}

function normKey(s) {
  return norm(s).toLowerCase();
}

const coa = readJson(COA_PATH);
const map = readJson(MAP_PATH);

if (!Array.isArray(coa)) {
  console.error(`ERROR: ${COA_PATH} is not an array`);
  process.exit(1);
}
if (!map || !Array.isArray(map.rules)) {
  console.error(`ERROR: ${MAP_PATH} must contain { "rules": [ ... ] }`);
  process.exit(1);
}

// Build a lookup set of valid QB account names
const coaNames = new Set(coa.map(a => normKey(a.name)).filter(Boolean));

// Validate mapping rules
const missingAccounts = new Map(); // qbAccount -> [category...]
const badRules = [];
const seenCategories = new Set();
const dupCategories = new Set();

for (const [idx, rule] of map.rules.entries()) {
  const category = norm(rule?.match?.category);
  const qbAccount = norm(rule?.qbAccount);

  if (!category || !qbAccount) {
    badRules.push({ idx, rule });
    continue;
  }

  const catKey = normKey(category);
  if (seenCategories.has(catKey)) dupCategories.add(category);
  else seenCategories.add(catKey);

  const acctKey = normKey(qbAccount);
  if (!coaNames.has(acctKey)) {
    if (!missingAccounts.has(qbAccount)) missingAccounts.set(qbAccount, []);
    missingAccounts.get(qbAccount).push(category);
  }
}

// Print results
console.log("COA CHECK RESULTS");
console.log("-----------------");
console.log(`COA accounts loaded: ${coa.length}`);
console.log(`Mapping rules found: ${map.rules.length}`);
console.log("");

if (badRules.length) {
  console.log(`❌ Bad rules (missing match.category or qbAccount): ${badRules.length}`);
  for (const r of badRules.slice(0, 20)) {
    console.log(`  - rule[${r.idx}] = ${JSON.stringify(r.rule)}`);
  }
  if (badRules.length > 20) console.log(`  ...and ${badRules.length - 20} more`);
  console.log("");
}

if (dupCategories.size) {
  console.log(`⚠️ Duplicate categories in rules: ${dupCategories.size}`);
  for (const c of [...dupCategories].sort()) console.log(`  - ${c}`);
  console.log("");
}

if (missingAccounts.size) {
  console.log(`❌ qbAccount names NOT FOUND in coa.json: ${missingAccounts.size}`);
  for (const [acct, cats] of [...missingAccounts.entries()].sort((a,b)=>a[0].localeCompare(b[0]))) {
    console.log(`\n  Missing QB Account: "${acct}"`);
    for (const c of cats.slice(0, 15)) console.log(`    - used by category: ${c}`);
    if (cats.length > 15) console.log(`    ...and ${cats.length - 15} more categories`);
  }
  console.log("");
  console.log("Fix: update qbAccount values in config/accountMap.json to EXACT names from coa.json.");
  process.exit(2);
}

console.log("✅ All qbAccount names in accountMap.json exist in coa.json");
process.exit(0);
