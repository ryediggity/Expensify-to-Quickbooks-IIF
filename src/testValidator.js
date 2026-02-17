const COLORS = {
  green: '\x1b[32m',
  reset: '\x1b[0m',
};

function green(text) {
  return `${COLORS.green}${text}${COLORS.reset}`;
}

import { resolveQbAccountForCategory } from './validateCategoryToAccount.js';

const tests = [
  'Car',                    // deny → ERROR (still throws)
  'Advertising',            // warning → continues
  'Maintenance',            // warning → continues
  'Office Supplies',         // OK
];

for (const cat of tests) {
  try {
    const acct = resolveQbAccountForCategory(cat);
    console.log(green(`OK: ${cat} → ${acct}`));
  } catch (e) {
    console.log(`\n--- ${cat} ---`);
    console.log(e.message);
  }
}
