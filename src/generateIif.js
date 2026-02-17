// src/generateIif.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateRow } from './validateRow.js';
import { loadVendorAliasIndex } from './vendorAliasIndex.js';
import { readZohoExportToCanonical, zohoExpenseToPipelineRow } from './zoho/readZohoExport.js';

// ---- IIF output filename formatting (minimal patch) ----
function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return null;
  const val = process.argv[idx + 1];
  if (!val || val.startsWith('--')) return '';
  return val;
}

function slugifyLabel(input) {
  const raw = (input ?? '').trim().toLowerCase();
  if (!raw) return 'noLabel';
  const slug = raw
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || 'noLabel';
}

function formatStampPT(date = new Date()) {
  // Enforce PT explicitly for consistency
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: '2-digit',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = dtf.formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));

  const day = String(parseInt(map.day, 10)); // no leading zero
  const mon = map.month.toLowerCase(); // jan, feb, ...
  const yy = map.year; // 2-digit year
  const hh = map.hour.padStart(2, '0');
  const mm = map.minute.padStart(2, '0');

  // e.g. 3jan26_19.30
  return `${day}${mon}${yy}_${hh}.${mm}`;
}

// ---- generator helpers  ----
function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function makeNameSet(list) {
  return new Set(
    (list || [])
      .map((x) => x?.name ?? x?.Name ?? x?.fullName ?? x?.FullName ?? '')
      .map((s) => String(s).trim())
      .filter(Boolean),
  );
}

function toSetFromDenylistJson(raw) {
  let arr = [];
  if (Array.isArray(raw)) arr = raw;
  else if (raw && typeof raw === 'object')
    arr = Array.isArray(raw.denied) ? raw.denied : Object.keys(raw);
  return new Set(arr.map((x) => String(x).trim()).filter(Boolean));
}

function esc(v) {
  return String(v ?? '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ').trim();
}

function fmt2(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) throw new Error(`Invalid amount: ${n}`);
  return x.toFixed(2);
}

// ---- Phase 6.5 split helpers ----
const SPLIT_SRC_CLASS = 'Rentals:Split to Rentals';
const SPLIT_SENTINEL_CLASS = '__SPLIT_TO_RENTALS__';
const SPLIT_TARGET_CLASSES = [
  // NOTE: These must match the *exact* class names from classes.json (case + punctuation).
  'Rentals:Paseo Lucido',
  'Rentals:Pomerado Unit 123',
  'Rentals:Pomerado Unit 215',
];

export function splitIntoThirds(totalPositiveDollars) {
  // Deterministic cent-splitting.
  // Example: 100.00 -> 33.34,33.33,33.33
  // Handles negative amounts by taking absolute value
  const totalCents = Math.abs(Math.round(Number(totalPositiveDollars) * 100));
  if (!Number.isFinite(totalCents)) throw new Error(`Invalid split amount: ${totalPositiveDollars}`);

  const base = Math.floor(totalCents / 3);
  let rem = totalCents % 3;

  return SPLIT_TARGET_CLASSES.map(() => {
    const cents = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
    return cents / 100;
  });
}

function timestampLocal() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(
    d.getHours(),
  )}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

// Only run main code if this file is executed directly (not imported)
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {

  const ROOT = process.cwd();

  const { zohoInputDir: INPUT_DIR, zohoProcessedDir: PROCESSED_DIR } =
  JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'paths.local.json'), 'utf8'));

  if (!fs.existsSync(INPUT_DIR)) {
    console.error(`Input directory not found:\n${INPUT_DIR}`);
    process.exit(1);
  }

  const csvFiles = fs
    .readdirSync(INPUT_DIR)
    .filter((f) => f.toLowerCase().endsWith('.csv'))
    .map((f) => path.join(INPUT_DIR, f));

  if (csvFiles.length === 0) {
    console.error(`No CSV files found in:\n${INPUT_DIR}`);
    process.exit(1);
  }

  const QB_REF_DIR = path.join(ROOT, 'src', 'QB reference files');
  const OUT_DIR = path.join(ROOT, 'output', 'iif');
  const CONFIG_DIR = path.join(ROOT, 'config');
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // ---- Load reference authorities
  const classesJson = readJson(path.join(QB_REF_DIR, 'classes.json'));
  const vendorsJson = readJson(path.join(QB_REF_DIR, 'vendors.json'));

  const refs = {
    classesSet: makeNameSet(classesJson),
    vendorsSet: makeNameSet(vendorsJson),
  };

  // ---- Load configs
  const maps = {
    accountMap: readJson(path.join(CONFIG_DIR, 'accountMap.json')),
    classMap: readJson(path.join(CONFIG_DIR, 'classMap.json')),
    denylist: toSetFromDenylistJson(
      readJson(path.join(CONFIG_DIR, 'categoryDenylist.json')),
    ),
  };

  // ---- Phase 6.5: Split to Rentals (hard-coded, works for all payment methods) ----
  // Allow the Expensify class "Rentals:Split to Rentals" without editing classMap.json on disk.
  maps.classMap[SPLIT_SRC_CLASS] = SPLIT_SENTINEL_CLASS;
  refs.classesSet.add(SPLIT_SENTINEL_CLASS);

  const policy = readJson(path.join(CONFIG_DIR, 'postingPolicy.json'));
  const aliasIndex = loadVendorAliasIndex(
    path.join(CONFIG_DIR, 'vendor_alias_map.csv'),
  );

  // ---- IIF output lines
  const lines = [];
  lines.push('!TRNS\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tMEMO');
  lines.push('!SPL\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tMEMO\tCLASS');
  lines.push('!ENDTRNS');

  const allIssues = [];
  let rowsSeen = 0;
  let txnsWritten = 0;

  for (const file of csvFiles) {
    const baseName = path.basename(file);
    console.log(`Now processing: ${baseName}`);

    const { expenses, skippedExported } = readZohoExportToCanonical(file, { skipExported: true });
    if (skippedExported) {
      console.log(`  Skipped Exported rows: ${skippedExported}`);
    }

    expenses.forEach((exp) => {
      rowsSeen++;
      const rowNum = exp._row;
      const row = zohoExpenseToPipelineRow(exp);

      const out = validateRow({ row, rowNum, refs, maps, policy, aliasIndex });
      out.issues.forEach((it) =>
        allIssues.push({ file: path.basename(file), ...it }),
      );

      if (!out.normalized) return;

      const t = out.normalized;

      // TRNS amount negative, SPL amount positive (enforced in validateRow)
      lines.push(
        [
          'TRNS',
          esc(t.trnsType),
          esc(t.date),
          esc(t.sourceAccount),
          esc(t.vendor),
          fmt2(t.trnsAmount),
          esc(t.memo),
        ].join('\t'),
      );

      // Phase 6.5: if the class is the split sentinel, write 3 SPL lines instead of 1.
      if (t.qbClass === SPLIT_SENTINEL_CLASS) {
        const splitAmts = splitIntoThirds(Number(t.splAmount));
        for (let i = 0; i < SPLIT_TARGET_CLASSES.length; i++) {
          lines.push(
            [
              'SPL',
              esc(t.trnsType),
              esc(t.date),
              esc(t.expenseAccount),
              esc(t.customerJob),
              fmt2(splitAmts[i]),
              esc(t.memo),
              esc(SPLIT_TARGET_CLASSES[i]),
            ].join('\t'),
          );
        }
      } else {
        lines.push(
          [
            'SPL',
            esc(t.trnsType),
            esc(t.date),
            esc(t.expenseAccount),
            esc(t.customerJob),
            fmt2(t.splAmount),
            esc(t.memo),
            esc(t.qbClass),
          ].join('\t'),
        );
      }

      lines.push('ENDTRNS');
      txnsWritten++;
    });
  }

  const errors = allIssues.filter((x) => x.level === 'ERROR');
  const warnings = allIssues.filter((x) => x.level === 'WARNING');

  console.log('\ngenerateIIf.js status');
  console.log('---------------------');
  console.log(`Files: ${csvFiles.length}`);
  console.log(`Rows scanned: ${rowsSeen}`);
  console.log(`Transactions written: ${txnsWritten}`);
  console.log(`Warnings: ${warnings.length}`);
  console.log(`Errors: ${errors.length}\n`);

  if (warnings.length) {
    console.log('Warnings (first 50):');
    warnings
      .slice(0, 50)
      .forEach((w) => console.log(`  [${w.file} row ${w.rowNum}] ${w.message}`));
    if (warnings.length > 50)
      console.log(`  ...and ${warnings.length - 50} more\n`);
  }

  if (errors.length) {
    console.log('Errors (first 50):');
    errors
      .slice(0, 50)
      .forEach((e) => console.log(`  [${e.file} row ${e.rowNum}] ${e.message}`));
    if (errors.length > 50)
      console.log(`  ...and ${errors.length - 50} more\n`);
    console.log('STOP: fix errors. No IIF will be generated.');
    process.exit(1);
  }

  // form the output file name with formatted date and optional --label
  const labelArg = getArgValue('--label'); // optional
  const label = slugifyLabel(labelArg);
  const stamp = formatStampPT(new Date());

  const outName = `zoho-${stamp}-${label}.iif`;
  const outPath = path.join(OUT_DIR, outName);
  fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');

  // Move processed CSVs from INPUT_DIR to PROCESSED_DIR
  await fs.promises.mkdir(PROCESSED_DIR, { recursive: true });

  const moveFailures = [];

  for (const filePath of csvFiles) {
    const baseName = path.basename(filePath);
    const toPath = path.join(PROCESSED_DIR, baseName);

    // Overwrite destination if it already exists
    try {
      await fs.promises.unlink(toPath);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }

    // Attempt move once; if it fails, log and continue
    try {
      await fs.promises.rename(filePath, toPath);
      console.log(`Moved CSV: "${baseName}" → processing complete`);
    } catch (err) {
      const code = err?.code || 'UNKNOWN';
      moveFailures.push({ baseName, code });
    }
  }

  // If any move failures, summarize at end (still exit 0)
  if (moveFailures.length) {
    console.warn(`\nMove failures (${moveFailures.length}):`);
    moveFailures.forEach((f) =>
      console.warn(`  - ${f.baseName} (${f.code})`),
    );
    console.warn('NOTE: IIF was generated; move failures require manual cleanup.\n');
  }

  // exit message
  console.log(`\nIIF successfully generated: ${outPath}`);
  console.log('\nRemember to update these expenses in Zoho as QB Status -> Exported.\n');
  process.exit(0);

} // End of main execution block
