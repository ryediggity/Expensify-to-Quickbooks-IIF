// src/vendorAliasIndex.js
import fs from "node:fs";

export function loadVendorAliasIndex(csvPath) {
  const map = new Map();
  if (!fs.existsSync(csvPath)) return map;

  const lines = fs.readFileSync(csvPath, "utf8").split(/\r?\n/).filter(Boolean);
  if (lines.length <= 1) return map;

  // header: expensify_merchant,qb_vendor
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const [exp, qb] = line.split(",").map(s => s.trim());
    if (exp && qb) map.set(exp, qb);
  }
  return map;
}
