// tests/validateRow.test.js
import { validateRow } from '../src/validateRow.js';
import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('Row Validation', () => {
  const mockRefs = {
    classesSet: new Set(['Engineering', 'Sales', 'Marketing']),
    vendorsSet: new Set(['Amazon.com', 'Starbucks']),
  };

  const mockMaps = {
    accountMap: {
      rules: [
        { match: { category: 'Office Supplies' }, qbAccount: 'Office Expenses', confirmed: true },
        { match: { category: 'Meals' }, qbAccount: 'Meals & Entertainment', confirmed: true },
      ],
    },
    classMap: {
      allowed: ['Engineering', 'Sales', 'Marketing'],
      map: {},
    },
    denylist: new Set(['car', 'benefits']),
  };

  const mockPolicy = {
    paymentMethodToTxn: {
      'CreditCard': { trnsType: 'CREDIT CARD', sourceAccount: 'Chase Visa' },
      'Check': { trnsType: 'CHECK', sourceAccount: 'Checking' },
    },
  };

  const mockAliasIndex = new Map();

  it('should validate complete valid row', () => {
    const row = {
      'Date': '2024-01-15',
      'Merchant': 'Amazon.com',
      'Description': 'Office supplies',
      'Category': 'Office Supplies',
      'Amount': '125.50',
      'Tag': 'CreditCard:Engineering:ClientA',
      'Receipt URL': 'https://expensify.com?transactionID=12345',
    };

    const result = validateRow({
      row,
      rowNum: 2,
      refs: mockRefs,
      maps: mockMaps,
      policy: mockPolicy,
      aliasIndex: mockAliasIndex,
    });

    assert.equal(result.issues.filter(i => i.level === 'ERROR').length, 0);
    assert(result.normalized);
    assert.equal(result.normalized.vendor, 'Amazon.com');
    assert.equal(result.normalized.expensifyId, '12345');
    assert(result.normalized.memo.includes('EXP|12345'));
  });

  it('should error on missing required fields', () => {
    const row = {
      'Date': '',
      'Merchant': '',
      'Description': 'Test',
      'Category': '',
      'Amount': '',
      'Tag': 'CreditCard:Engineering:ClientA',
      'Receipt URL': '',
    };

    const result = validateRow({
      row,
      rowNum: 2,
      refs: mockRefs,
      maps: mockMaps,
      policy: mockPolicy,
      aliasIndex: mockAliasIndex,
    });

    const errors = result.issues.filter(i => i.level === 'ERROR');
    assert(errors.some(e => e.message.includes('Missing Date')));
    assert(errors.some(e => e.message.includes('Missing Merchant')));
    assert(errors.some(e => e.message.includes('Missing Category')));
    assert(errors.some(e => e.message.includes('Missing Amount')));
  });

  it('should error on missing tag', () => {
    const row = {
      'Date': '2024-01-15',
      'Merchant': 'Amazon.com',
      'Description': 'Test',
      'Category': 'Office Supplies',
      'Amount': '100',
      'Tag': '',
      'Receipt URL': '',
    };

    const result = validateRow({
      row,
      rowNum: 2,
      refs: mockRefs,
      maps: mockMaps,
      policy: mockPolicy,
      aliasIndex: mockAliasIndex,
    });

    const errors = result.issues.filter(i => i.level === 'ERROR');
    assert(errors.some(e => e.message.includes('Missing Tag')));
  });

  it('should error on invalid date format', () => {
    const row = {
      'Date': 'Jan 15, 2024',
      'Merchant': 'Amazon.com',
      'Description': 'Test',
      'Category': 'Office Supplies',
      'Amount': '100',
      'Tag': 'CreditCard:Engineering:ClientA',
      'Receipt URL': '',
    };

    const result = validateRow({
      row,
      rowNum: 2,
      refs: mockRefs,
      maps: mockMaps,
      policy: mockPolicy,
      aliasIndex: mockAliasIndex,
    });

    const errors = result.issues.filter(i => i.level === 'ERROR');
    assert(errors.some(e => e.message.includes('Invalid Date')));
  });

  it('should error on invalid amount', () => {
    const row = {
      'Date': '2024-01-15',
      'Merchant': 'Amazon.com',
      'Description': 'Test',
      'Category': 'Office Supplies',
      'Amount': 'abc',
      'Tag': 'CreditCard:Engineering:ClientA',
      'Receipt URL': '',
    };

    const result = validateRow({
      row,
      rowNum: 2,
      refs: mockRefs,
      maps: mockMaps,
      policy: mockPolicy,
      aliasIndex: mockAliasIndex,
    });

    const errors = result.issues.filter(i => i.level === 'ERROR');
    assert(errors.some(e => e.message.includes('Invalid Amount')));
  });

  it('should error on unknown payment method', () => {
    const row = {
      'Date': '2024-01-15',
      'Merchant': 'Amazon.com',
      'Description': 'Test',
      'Category': 'Office Supplies',
      'Amount': '100',
      'Tag': 'BitcoinWallet:Engineering:ClientA',
      'Receipt URL': '',
    };

    const result = validateRow({
      row,
      rowNum: 2,
      refs: mockRefs,
      maps: mockMaps,
      policy: mockPolicy,
      aliasIndex: mockAliasIndex,
    });

    const errors = result.issues.filter(i => i.level === 'ERROR');
    assert(errors.some(e => e.message.includes('Unknown payment method')));
  });

  it('should error on disallowed class', () => {
    const row = {
      'Date': '2024-01-15',
      'Merchant': 'Amazon.com',
      'Description': 'Test',
      'Category': 'Office Supplies',
      'Amount': '100',
      'Tag': 'CreditCard:FakeClass:ClientA',
      'Receipt URL': '',
    };

    const result = validateRow({
      row,
      rowNum: 2,
      refs: mockRefs,
      maps: mockMaps,
      policy: mockPolicy,
      aliasIndex: mockAliasIndex,
    });

    const errors = result.issues.filter(i => i.level === 'ERROR');
    assert(errors.some(e => e.message.includes('not allowed')));
  });

  it('should warn on missing receipt URL', () => {
    const row = {
      'Date': '2024-01-15',
      'Merchant': 'Amazon.com',
      'Description': 'Test',
      'Category': 'Office Supplies',
      'Amount': '100',
      'Tag': 'CreditCard:Engineering:ClientA',
      'Receipt URL': '',
    };

    const result = validateRow({
      row,
      rowNum: 2,
      refs: mockRefs,
      maps: mockMaps,
      policy: mockPolicy,
      aliasIndex: mockAliasIndex,
    });

    const warnings = result.issues.filter(i => i.level === 'WARNING');
    assert(warnings.some(w => w.message.includes('Receipt URL missing')));
  });

  it('should parse date in YYYY-MM-DD format', () => {
    const row = {
      'Date': '2024-01-15',
      'Merchant': 'Amazon.com',
      'Description': 'Test',
      'Category': 'Office Supplies',
      'Amount': '100',
      'Tag': 'CreditCard:Engineering:ClientA',
      'Receipt URL': '',
    };

    const result = validateRow({
      row,
      rowNum: 2,
      refs: mockRefs,
      maps: mockMaps,
      policy: mockPolicy,
      aliasIndex: mockAliasIndex,
    });

    assert(result.normalized);
    assert.equal(result.normalized.date, '01/15/2024');
  });

  it('should parse date in MM/DD/YYYY format', () => {
    const row = {
      'Date': '1/15/2024',
      'Merchant': 'Amazon.com',
      'Description': 'Test',
      'Category': 'Office Supplies',
      'Amount': '100',
      'Tag': 'CreditCard:Engineering:ClientA',
      'Receipt URL': '',
    };

    const result = validateRow({
      row,
      rowNum: 2,
      refs: mockRefs,
      maps: mockMaps,
      policy: mockPolicy,
      aliasIndex: mockAliasIndex,
    });

    assert(result.normalized);
    assert.equal(result.normalized.date, '01/15/2024');
  });

  it('should handle amounts with dollar signs and commas', () => {
    const row = {
      'Date': '2024-01-15',
      'Merchant': 'Amazon.com',
      'Description': 'Test',
      'Category': 'Office Supplies',
      'Amount': '$1,234.56',
      'Tag': 'CreditCard:Engineering:ClientA',
      'Receipt URL': '',
    };

    const result = validateRow({
      row,
      rowNum: 2,
      refs: mockRefs,
      maps: mockMaps,
      policy: mockPolicy,
      aliasIndex: mockAliasIndex,
    });

    assert(result.normalized);
    assert.equal(result.normalized.splAmount, 1234.56);
    assert.equal(result.normalized.trnsAmount, -1234.56);
  });
});