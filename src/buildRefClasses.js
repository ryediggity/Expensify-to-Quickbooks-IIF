import fs from 'fs';
import path from 'path';
import { parseIif } from './parseIif.js';

const { classesIif: IN } =
  JSON.parse(fs.readFileSync(path.join('config', 'paths.local.json'), 'utf8'));
const OUT = path.join('src', 'QB reference files', 'classes.json');

const { rows } = parseIif(IN);

// QuickBooks classes usually live under CLASS tag
const classes = (rows['CLASS'] || []).map(c => ({
  name: (c['NAME'] || '').trim(),
  parent: (c['PARENT'] || '').trim(),
  inactive: (c['INACTIVE'] || '').toString().trim(),
}));

if (!classes.length) {
  console.error('ERROR: No CLASS records found. Check IIF file.');
  process.exit(1);
}

const names = classes.map(x => x.name.toLowerCase());
const dupes = names.filter((x, i) => names.indexOf(x) !== i);
if (dupes.length) {
  console.warn('WARNING: Duplicate class names:', [...new Set(dupes)]);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(classes, null, 2), 'utf8');

console.log(`Wrote ${classes.length} classes → ${OUT}`);
