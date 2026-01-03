// src/vendorResolve.js
export function resolveVendor(expensifyMerchant, vendorsSet, aliasIndex) {
  const raw = String(expensifyMerchant ?? "").trim();
  if (!raw) return { level: "ERROR", qbVendor: "", message: "Blank merchant/vendor" };

  // 1) Exact QB vendor match
  if (vendorsSet.has(raw)) return { level: "OK", qbVendor: raw, message: "" };

  // 2) Alias map exact
  const aliased = aliasIndex.get(raw);
  if (aliased) {
    if (vendorsSet.has(aliased)) return { level: "OK", qbVendor: aliased, message: "" };
    return { level: "ERROR", qbVendor: "", message: `Alias for "${raw}" points to missing QB vendor "${aliased}"` };
  }

  // 3) Normalized match (safe)
  const norm = normalize(raw);
  const candidates = [];
  for (const v of vendorsSet) {
    if (normalize(v) === norm) candidates.push(v);
  }
  if (candidates.length === 1) {
    return {
      level: "WARNING",
      qbVendor: candidates[0],
      message: `Vendor normalized match: "${raw}" -> "${candidates[0]}" (add to vendor_alias_map.csv to lock)`,
    };
  }
  if (candidates.length > 1) {
    return { level: "ERROR", qbVendor: "", message: `Vendor match ambiguous for "${raw}": ${candidates.join(", ")}` };
  }

  return { level: "ERROR", qbVendor: "", message: `Vendor "${raw}" not found (add alias or fix merchant)` };
}

function normalize(s) {
  return String(s)
    .toLowerCase()
    .replace(/https?:\/\/|www\./g, "")
    .replace(/\.(com|net|org)\b/g, "")
    .replace(/\b(inc|llc|l\.l\.c\.|co|corp|corporation|ltd)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
