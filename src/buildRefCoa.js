import fs from 'fs';
import path from 'path';
import { parseIif } from './parseIif.js';

const { coaIif: IN } =
  JSON.parse(fs.readFileSync(path.join('config', 'paths.local.json'), 'utf8'));
const OUT = path.join('src', 'QB reference files', 'coa.json');

const { rows } = parseIif(IN);

const accnts = rows['ACCNT'] || [];

const coa = accnts.map(a => ({
  name: (a['NAME'] || '').trim(),
  type: (a['ACCNTTYPE'] || '').trim(),
  desc: (a['DESC'] || '').trim(),
  number: (a['ACCNUM'] || '').trim(),
  inactive: (a['INACTIVE'] || '').toString().trim(),
}));

if (!coa.length) {
  console.error('ERROR: No ACCNT records found. Check IIF file.');
  process.exit(1);
}

const names = coa.map(x => x.name.toLowerCase());
const dupes = names.filter((x, i) => names.indexOf(x) !== i);
if (dupes.length) {
  console.warn('WARNING: Duplicate account names:', [...new Set(dupes)]);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(coa, null, 2), 'utf8');

console.log(`Wrote ${coa.length} accounts → ${OUT}`);
