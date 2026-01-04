// tests/vendorResolve.test.js
import { resolveVendor } from "../src/vendorResolve.js";
import { describe, it } from "node:test";
import assert from "node:assert";

describe("Vendor Resolution", () => {
  const vendorsSet = new Set([
    "Amazon.com",
    "Starbucks Coffee",
    "Microsoft Corporation",
    "Apple Inc.",
  ]);

  const aliasIndex = new Map([
    ["AMZN", "Amazon.com"],
    ["SBUX", "Starbucks Coffee"],
  ]);

  it("should match exact vendor name", () => {
    const result = resolveVendor("Amazon.com", vendorsSet, aliasIndex);
    
    assert.equal(result.level, "OK");
    assert.equal(result.qbVendor, "Amazon.com");
  });

  it("should use alias map", () => {
    const result = resolveVendor("AMZN", vendorsSet, aliasIndex);
    
    assert.equal(result.level, "OK");
    assert.equal(result.qbVendor, "Amazon.com");
  });

  it("should not match when normalization differs too much", () => {
    const result = resolveVendor("amazon com", vendorsSet, aliasIndex);
    
    assert.equal(result.level, "ERROR");
    assert(result.message.includes("not found"));
  });

  it("should match ignoring common suffixes", () => {
    const result = resolveVendor("Microsoft Corp.", vendorsSet, aliasIndex);
    
    assert.equal(result.level, "WARNING");
    assert.equal(result.qbVendor, "Microsoft Corporation");
  });

  it("should error on blank merchant", () => {
    const result = resolveVendor("", vendorsSet, aliasIndex);
    
    assert.equal(result.level, "ERROR");
    assert(result.message.includes("Blank"));
  });

  it("should error on not found", () => {
    const result = resolveVendor("Unknown Vendor", vendorsSet, aliasIndex);
    
    assert.equal(result.level, "ERROR");
    assert(result.message.includes("not found"));
  });

  it("should error on broken alias", () => {
    const badAlias = new Map([["TEST", "Nonexistent Vendor"]]);
    const result = resolveVendor("TEST", vendorsSet, badAlias);
    
    assert.equal(result.level, "ERROR");
    assert(result.message.includes("missing QB vendor"));
  });

  it("should not match when special characters are removed", () => {
    const vendors = new Set(["Joe's Coffee & Tea"]);
    const result = resolveVendor("joes coffee tea", vendors, new Map());
    
    assert.equal(result.level, "ERROR");
    assert(result.message.includes("not found"));
  });
});