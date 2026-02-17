const COLORS = {
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  green: '\x1b[32m',
  reset: '\x1b[0m',
};

function red(text) {
  return `${COLORS.red}${text}${COLORS.reset}`;
}
function yellow(text) {
  return `${COLORS.yellow}${text}${COLORS.reset}`;
}
function green(text) {
  return `${COLORS.green}${text}${COLORS.reset}`;
}

import fs from 'fs';
import path from 'path';

const COA_PATH = path.join('src', 'QB reference files', 'coa.json');
const MAP_PATH = path.join('config', 'accountMap.json');
const DENY_PATH = path.join('config', 'categoryDenylist.json');

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function norm(s) {
  return (s ?? '').toString().trim();
}

function key(s) {
  return norm(s).toLowerCase();
}

const coa = readJson(COA_PATH);
const mapCfg = readJson(MAP_PATH);
const denyCfg = fs.existsSync(DENY_PATH) ? readJson(DENY_PATH) : { deny: [] };

const coaNames = new Set(coa.map(a => key(a.name)).filter(Boolean));
const denySet = new Set((denyCfg.deny || []).map(key));

export function resolveQbAccountForCategory(category) {
  const cat = norm(category);
  const catKey = key(cat);

  // Zoho categories are imported from QuickBooks accounts and match QB names exactly.
  // If the category already exists in the Chart of Accounts, accept it directly
  // (no mapping rules required).
  if (coaNames.has(catKey)) {
    return cat;
  }

  // 1) Denylist → ERROR
  if (denySet.has(catKey)) {
    const msg =
      denyCfg.message ||
      'This Expensify category exists only in Expensify and not in QuickBooks. Choose an existing QuickBooks category/account instead.';

    const err = new Error(
      `\n${red(`ERROR: Category "${cat}" is denied.`)}\n${msg}\n`,
    );
    err.code = 'DENIED_CATEGORY';
    throw err;
  }

  // 2) Find mapping rule
  const rule = (mapCfg.rules || []).find(
    r => key(r?.match?.category) === catKey,
  );

  if (!rule) {
    const err = new Error(
      `\n${red(`ERROR: No mapping found for category "${cat}".`)}\n` +
      'Add a rule in config/accountMap.json mapping it to an existing QuickBooks account.\n',
    );
    err.code = 'MISSING_MAPPING';
    throw err;
  }

  const qbAccount = norm(rule.qbAccount);
  if (!qbAccount) {
    const err = new Error(
      `\n${red(`ERROR: Mapping for "${cat}" has an empty qbAccount.`)}\n`,
    );
    err.code = 'EMPTY_QB_ACCOUNT';
    throw err;
  }

  // 3) Ensure QB account exists
  if (!coaNames.has(key(qbAccount))) {
    const err = new Error(
      `\n${red(`ERROR: Mapped QuickBooks account "${qbAccount}" does not exist in the Chart of Accounts.`)}\n`,
    );
    err.code = 'QB_ACCOUNT_NOT_FOUND';
    throw err;
  }

  // 4) Unconfirmed mapping → WARNING stop
  if (rule.confirmed === false) {
    console.warn(
      `\n${yellow('WARNING: Review suggested.')}\n` +
      `Category "${cat}" maps to QuickBooks account "${qbAccount}".\n` +
      'If this is not intended, update config/accountMap.json (or change the category in Expensify).\n',
    );
    // continue; do NOT stop
  }

  return qbAccount;
}
