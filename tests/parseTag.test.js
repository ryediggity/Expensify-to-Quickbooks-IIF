// tests/parseTag.test.js
import { parseTag } from '../src/parseTag.js';
import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('Tag Parser', () => {
  it('should parse standard tag format', () => {
    const result = parseTag('CreditCard:Engineering:ClientA');
    
    assert.equal(result.paymentMethod, 'CreditCard');
    assert.equal(result.qbClassRaw, 'Engineering');
    assert.equal(result.customerJob, 'ClientA');
  });

  it('should handle escaped colons', () => {
    const result = parseTag('Card:Eng\\:Dept:Client\\:Project');
    
    assert.equal(result.paymentMethod, 'Card');
    assert.equal(result.qbClassRaw, 'Eng:Dept');
    assert.equal(result.customerJob, 'Client:Project');
  });

  it('should handle missing parts', () => {
    const result = parseTag('CreditCard:Engineering:');
    
    assert.equal(result.paymentMethod, 'CreditCard');
    assert.equal(result.qbClassRaw, 'Engineering');
    assert.equal(result.customerJob, '');
  });

  it('should handle only payment method', () => {
    const result = parseTag('CreditCard');
    
    assert.equal(result.paymentMethod, 'CreditCard');
    assert.equal(result.qbClassRaw, '');
    assert.equal(result.customerJob, '');
  });

  it('should handle empty string', () => {
    const result = parseTag('');
    
    assert.equal(result.paymentMethod, '');
    assert.equal(result.qbClassRaw, '');
    assert.equal(result.customerJob, '');
  });

  it('should handle null/undefined', () => {
    const result1 = parseTag(null);
    const result2 = parseTag(undefined);
    
    assert.equal(result1.paymentMethod, '');
    assert.equal(result2.paymentMethod, '');
  });

  it('should trim whitespace', () => {
    const result = parseTag('  Card : Eng : Client  ');
    
    assert.equal(result.paymentMethod, 'Card');
    assert.equal(result.qbClassRaw, 'Eng');
    assert.equal(result.customerJob, 'Client');
  });
});