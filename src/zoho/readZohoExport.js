import fs from 'node:fs';
import { parseCsv } from '../csv.js';

const REQUIRED_HEADERS = [
  'Expense ID',
  'Expense Date',
  'Expense Amount',
  'Expense Currency Code',
  'Merchant Name',
  'Expense Category',
  'Expense.CF.Payment Method',
  'Expense.CF.QB Status',
];

function parseAmount(val) {
  const s = String(val ?? '').trim();
  if (!s) return NaN;
  const cleaned = s.replace(/[$,]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function t(val) {
  return String(val ?? '').trim();
}

function assertZohoHeaders(headers) {
  const missing = REQUIRED_HEADERS.filter(h => !headers.includes(h));
  if (missing.length) {
    throw new Error(
      `Not a supported Zoho export CSV. Missing headers: ${missing.join(', ')}`,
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

  const input = fs.readFileSync(csvPath, 'utf8');
  const { headers, records } = parseCsv(input);
  assertZohoHeaders(headers);

  let skippedExported = 0;

  const expenses = records
    .map((r, idx) => {
      const qb_status = t(r['Expense.CF.QB Status']);

      if (skipExported && qb_status.toLowerCase() === 'exported') {
        skippedExported += 1;
        return null;
      }

      const amount = parseAmount(r['Expense Amount']);

      return {
        _row: idx + 2, // header row is 1
        source_id: t(r['Expense ID']),
        date: t(r['Expense Date']),
        amount, // positive number expected; validator can enforce > 0
        currency: t(r['Expense Currency Code']) || t(r['Currency Code']),
        merchant: t(r['Merchant Name']),
        qb_account: t(r['Expense Category']),
        class: t(r['Expense.CF.Class']),
        customer_job: t(r['Expense.CF.Customer or Job']),
        payment_method: t(r['Expense.CF.Payment Method']),
        qb_status,
        memo: t(r['Expense Description']),
        _raw: r,
      };
    })
    .filter(Boolean);

  return { expenses, skippedExported };
}

// ---------------- Adapter ----------------
// Downstream code (validateRow + IIF generator) currently expects an
// "Expenses Basic"-shaped row with Expensify-style headers.
//
// To keep downstream behavior unchanged while removing Expensify as an input
// source, we adapt a canonical Zoho expense into that row shape.
//
// Columns produced:
//   Date, Merchant, Description, Category, Amount, Tag, Receipt URL
//
// Tag format remains: PaymentMethod:Class:Customer
// Escaped colons (\:) are preserved inside tokens.
export function zohoExpenseToPipelineRow(exp) {
  const escapeColons = (s) => String(s ?? '').replace(/:/g, '\\:');

  const payment = escapeColons(exp.payment_method);
  const klass = escapeColons(exp.class);
  const cust = escapeColons(exp.customer_job);

  const tag = [payment, klass, cust].join(':');

  // validateRow() appends memo suffix when Receipt URL contains transactionID=####
  // We synthesize a lightweight value that preserves that behavior.
  const receiptUrl = exp.source_id ? `transactionID=${exp.source_id}` : '';

  return {
    'Date': exp.date,
    'Merchant': exp.merchant,
    'Description': exp.memo,
    'Category': exp.qb_account,
    'Amount': exp.amount,
    'Tag': tag,
    'Receipt URL': receiptUrl,
  };
}
