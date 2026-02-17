import fs from 'fs';
import path from 'path';

const COA_PATH = path.join('output', 'logs', 'coa.json');

// The mismatches we already detected
const missing = [
  'Advertising',
  'Benefits',
  'Car',
  'Equipment',
  'Fees',
  'Home Office',
  'Interest',
  'Labor',
  'Maintenance',
  'Materials',
  'Meals and Entertainment',
  'Other',
  'Professional Services',
  'Taxes',
  'Travel',
];

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function norm(s) {
  return (s ?? '').toString().trim();
}

function key(s) {
  return norm(s).toLowerCase();
}

// simple similarity scoring for account names
function score(target, candidate) {
  const t = key(target);
  const c = key(candidate);

  let s = 0;

  if (c.includes(t)) s += 40;
  if (t.includes(c)) s += 25;

  const tt = new Set(t.split(/[\s:&-]+/));
  const cc = new Set(c.split(/[\s:&-]+/));
  for (const tok of tt) if (cc.has(tok)) s += 10;

  s -= Math.abs(t.length - c.length);

  return s;
}

const coa = readJson(COA_PATH);
const coaNames = coa.map(a => norm(a.name)).filter(Boolean);

console.log('COA MATCH SUGGESTIONS');
console.log('---------------------');

for (const m of missing) {
  const ranked = coaNames
    .map(name => ({ name, s: score(m, name) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 8);

  console.log(`\nMissing: "${m}"`);
  for (const r of ranked) {
    console.log(`  - ${r.name}`);
  }
}
