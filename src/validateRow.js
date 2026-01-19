// src/validateRow.js
//
// Expenses Basic (CSV) validator + normalizer
// - Tag is REQUIRED (PaymentMethod:Class:Customer)
// - Receipt URL is OPTIONAL (no blocking if missing)
// - If Receipt URL contains transactionID=####, we append "| EXP|####" to memo on TRNS + SPL
// - PaymentMethod -> TRNSTYPE + source account via postingPolicy.json
// - Class allowlist via classMap.json + QB classes.json
// - Category -> QB account via resolveQbAccountForCategory()
// - Vendor must resolve to existing QB vendor via alias/normalization rules

import { resolveQbAccountForCategory } from "./validateCategoryToAccount.js";
import { parseTag } from "./parseTag.js";
import { resolveVendor } from "./vendorResolve.js";

// ---- Phase 6.5: hard-coded split directive class (NOT a real QB class)
// User selects this as the Expensify Class (via Tag parsing). We normalize it to a
// sentinel token so validation can pass without polluting classMap.json.
const SPLIT_SRC_CLASS = "Rentals:Split to Rentals";
const SPLIT_SENTINEL_CLASS = "__SPLIT_TO_RENTALS__";
const SPLIT_TARGET_CLASSES = [
  // NOTE: These must match the *exact* class names from classes.json (case + punctuation).
  "Rentals:Paseo Lucido",
  "Rentals:Pomerado Unit 123",
  "Rentals:Pomerado Unit 215",
];

export function validateRow({ row, rowNum, refs, maps, policy, aliasIndex }) {
  const issues = [];

  // ---- Expenses Basic column mapping
  const dateRaw = row["Date"];
  const merchantRaw = row["Merchant"];
  const memoBase = row["Description"];
  const category = row["Category"];
  const amountRaw = row["Amount"];
  const tagRaw = row["Tag"];
  const receiptUrl = row["Receipt URL"];

  // ---- Required fields
  if (!dateRaw) issues.push({ level: "ERROR", rowNum, message: "Missing Date" });
  if (!merchantRaw) issues.push({ level: "ERROR", rowNum, message: "Missing Merchant" });
  if (!category) issues.push({ level: "ERROR", rowNum, message: "Missing Category" });
  if (!amountRaw) issues.push({ level: "ERROR", rowNum, message: "Missing Amount" });

  // ---- Receipt URL is OPTIONAL (warn only)
  let expensifyId = "";

  if (receiptUrl && String(receiptUrl).trim() !== "") {
    expensifyId = extractExpensifyId(receiptUrl);
    if (!expensifyId) {
      issues.push({
        level: "WARNING",
        rowNum,
        message: "Receipt URL present but no transactionID found",
      });
    }
  } else {
    issues.push({
      level: "WARNING",
      rowNum,
      message: "Receipt URL missing (no receipt attached)",
    });
  }

  // ---- Normalize date + amount
  const date = normalizeDate(dateRaw);
  if (!date) issues.push({ level: "ERROR", rowNum, message: `Invalid Date "${dateRaw}"` });

  const amount = normalizeMoney(amountRaw);
  if (amount === null) issues.push({ level: "ERROR", rowNum, message: `Invalid Amount "${amountRaw}"` });

  // ---- Tag is REQUIRED for posting intent
  if (!tagRaw || String(tagRaw).trim() === "") {
    issues.push({
      level: "ERROR",
      rowNum,
      message: "Missing Tag (expected PaymentMethod:Class:Customer)",
    });
  }

  // Parse Tag only if present
  let paymentMethod = "";
  let qbClassRaw = "";
  let customerJob = "";

  if (tagRaw && String(tagRaw).trim() !== "") {
    const parsed = parseTag(tagRaw);
    paymentMethod = parsed.paymentMethod;
    qbClassRaw = parsed.qbClassRaw;
    customerJob = parsed.customerJob;

    if (!paymentMethod) issues.push({ level: "ERROR", rowNum, message: `Tag missing PaymentMethod: "${tagRaw}"` });
    if (!qbClassRaw) issues.push({ level: "ERROR", rowNum, message: `Tag missing Class: "${tagRaw}"` });
    if (!customerJob) issues.push({ level: "WARNING", rowNum, message: `Tag missing Customer:Job: "${tagRaw}"` });
  }

  // ---- Posting policy (Payment Method → TRNSTYPE + source account)
  let posting = null;
  if (paymentMethod) {
    posting = policy.paymentMethodToTxn?.[paymentMethod] ?? null;
    if (!posting) {
      issues.push({
        level: "ERROR",
        rowNum,
        message: `Unknown payment method "${paymentMethod}" (not in postingPolicy.json)`,
      });
    } else {
      if (posting.trnsType !== "CHECK" && posting.trnsType !== "CREDIT CARD") {
        issues.push({
          level: "ERROR",
          rowNum,
          message: `Invalid TRNSTYPE "${posting.trnsType}" for "${paymentMethod}"`,
        });
      }
      if (!posting.sourceAccount) {
        issues.push({
          level: "ERROR",
          rowNum,
          message: `Missing sourceAccount for "${paymentMethod}" in postingPolicy.json`,
        });
      }
    }
  }

  // ---- Class allowlist enforcement (Class from Tag -> classMap -> QB classes)
  // Special-case Phase 6.5: "Rentals:Split to Rentals" is a directive, not a real QB class.
  // We normalize it to a sentinel class token so downstream IIF generation can fan it out.
  let mappedClass = "";

  if (qbClassRaw) {
    if (qbClassRaw === SPLIT_SRC_CLASS) {
      mappedClass = SPLIT_SENTINEL_CLASS;

      // Ensure the *real* target classes exist in QB.
      for (const c of SPLIT_TARGET_CLASSES) {
        if (!refs.classesSet.has(c)) {
          issues.push({
            level: "ERROR",
            rowNum,
            message: `Split-to-rentals target class "${c}" not found in QuickBooks classes.json`,
          });
        }
      }
    } else {
      // 1) Allowlist check
      if (!maps.classMap.allowed.includes(qbClassRaw)) {
        issues.push({
          level: "ERROR",
          rowNum,
          message: `Class "${qbClassRaw}" not allowed (not in classMap.json)`,
        });
      } else {
        // 2) Mapping (identity or remap)
        mappedClass = maps.classMap.map?.[qbClassRaw] ?? qbClassRaw;

        // 3) Final QB existence check
        if (!refs.classesSet.has(mappedClass)) {
          issues.push({
            level: "ERROR",
            rowNum,
            message: `Mapped class "${mappedClass}" not found in QuickBooks classes.json`,
          });
        }
      }
    }
  }

  // ---- Category → QuickBooks Account (positional args)
  let expenseAccount = "";
  try {
    const result = resolveQbAccountForCategory(category, maps.accountMap, maps.denylist);

    // Resolver may return a string or an object.
    if (typeof result === "string") {
      expenseAccount = result;
    } else {
      expenseAccount = result.accountName ?? result.account ?? result.qbAccount ?? "";
      const level = result.level ?? result.status ?? (result.warning ? "WARNING" : "OK");
      const message = result.message ?? result.reason ?? "";
      if (level === "WARNING" && message) issues.push({ level: "WARNING", rowNum, message });
    }

    if (!expenseAccount) {
      issues.push({ level: "ERROR", rowNum, message: `No account resolved for category "${category}"` });
    }
  } catch (e) {
    issues.push({ level: "ERROR", rowNum, message: e.message || String(e) });
  }

  // ---- Vendor resolution (exact → alias → normalized)
  const vendorResult = resolveVendor(merchantRaw, refs.vendorsSet, aliasIndex);
  if (vendorResult.level === "ERROR") issues.push({ level: "ERROR", rowNum, message: vendorResult.message });
  if (vendorResult.level === "WARNING") issues.push({ level: "WARNING", rowNum, message: vendorResult.message });

  const vendor = vendorResult.qbVendor || "";

  // ---- Memo: append "| EXP|<id>" only if we have an id
  const memo = expensifyId
    ? buildMemo(memoBase, "| EXP|", expensifyId)
    : String(memoBase ?? "").trim();

  // ---- Stop if any ERRORs
  if (issues.some(i => i.level === "ERROR")) {
    return { issues, normalized: null };
  }

  // ---- Normalized output for IIF generation
  return {
    issues,
    normalized: {
      expensifyId,                  // may be ""
      trnsType: posting.trnsType,   // "CREDIT CARD" | "CHECK"
      date,                         // MM/DD/YYYY
      sourceAccount: posting.sourceAccount,
      vendor,                       // TRNS NAME
      expenseAccount,               // SPL ACCNT
      customerJob: customerJob || "", // SPL NAME
      qbClass: mappedClass,         // SPL CLASS
      memo,
      trnsAmount: -Math.abs(amount), // TRNS negative
      splAmount: Math.abs(amount),   // SPL positive
    },
  };
}

// ---------------- Helpers ----------------

function extractExpensifyId(receiptUrl) {
  const s = String(receiptUrl ?? "").trim();
  if (!s) return "";

  const m = s.match(/transactionID=(\d+)/);
  return m ? m[1] : "";
}

function normalizeMoney(v) {
  const s = String(v ?? "").replace(/[$,]/g, "").trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// Accepts YYYY-MM-DD or MM/DD/YYYY → MM/DD/YYYY
function normalizeDate(v) {
  const s = String(v ?? "").trim();

  const m1 = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m1) return `${m1[2]}/${m1[3]}/${m1[1]}`;

  const m2 = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m2) return `${m2[1].padStart(2, "0")}/${m2[2].padStart(2, "0")}/${m2[3]}`;

  return null;
}

function buildMemo(base, prefix, id) {
  const b = String(base ?? "").trim();
  const suffix = `${prefix}${id}`;
  if (!id) return b;
  if (b.endsWith(suffix)) return b;
  return b ? `${b} ${suffix}` : suffix;
}
