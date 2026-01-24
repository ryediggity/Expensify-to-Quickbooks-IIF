import fs from "node:fs";
import { parse } from "csv-parse/sync";

const REQUIRED_HEADERS = [
  "Expense ID",
  "Expense Date",
  "Expense Amount",
  "Expense Currency Code",
  "Merchant Name",
  "Expense Category",
  "Expense.CF.Payment Method",
  "Expense.CF.QB Status",
];

function parseAmount(val) {
  const s = String(val ?? "").trim();
  if (!s) return NaN;
  const cleaned = s.replace(/[$,]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function t(val) {
  return String(val ?? "").trim();
}

function assertZohoHeaders(headers) {
  const missing = REQUIRED_HEADERS.filter(h => !headers.includes(h));
  if (missing.length) {
    throw new Error(
      `Not a supported Zoho export CSV. Missing headers: ${missing.join(", ")}`
    );
  }
}

/**
 * Reads Zoho "Export to QB" CSV and returns canonical expenses.
 *
 * @param {string} csvPath
 * @param {{ skipExported?: boolean }} opts
 * @returns {{ expenses: any[], skippedExported: number }}
 */
export function readZohoExportToCanonical(csvPath, opts = {}) {
  const skipExported = opts.skipExported ?? true;

  const input = fs.readFileSync(csvPath, "utf8");
  const rows = parse(input, {
    columns: true,
    skip_empty_lines: true,
    relax_quotes: true,
    relax_column_count: true,
    bom: true,
  });

  const headers = rows.length ? Object.keys(rows[0]) : [];
  assertZohoHeaders(headers);

  let skippedExported = 0;

  const expenses = rows
    .map((r, idx) => {
      const qb_status = t(r["Expense.CF.QB Status"]);

      if (skipExported && qb_status.toLowerCase() === "exported") {
        skippedExported += 1;
        return null;
      }

      const amount = parseAmount(r["Expense Amount"]);

      return {
        _row: idx + 2, // header row is 1
        source_id: t(r["Expense ID"]),
        date: t(r["Expense Date"]),
        amount, // positive number expected; validator can enforce > 0
        currency: t(r["Expense Currency Code"]) || t(r["Currency Code"]),
        merchant: t(r["Merchant Name"]),
        qb_account: t(r["Expense Category"]),
        class: t(r["Expense.CF.Class"]),
        customer_job: t(r["Expense.CF.Customer or Job"]),
        payment_method: t(r["Expense.CF.Payment Method"]),
        qb_status,
        memo: t(r["Expense Description"]),
        _raw: r,
      };
    })
    .filter(Boolean);

  return { expenses, skippedExported };
}
