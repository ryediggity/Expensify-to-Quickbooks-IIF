// tests/vendorAliasIndex.test.js
import { loadVendorAliasIndex } from "../src/vendorAliasIndex.js";
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

describe("Vendor Alias Index Loader", () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "test-"));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("should load valid alias CSV", () => {
    const csvPath = path.join(tempDir, "aliases.csv");
    fs.writeFileSync(csvPath, `expensify_merchant,qb_vendor
AMZN,Amazon.com
SBUX,Starbucks Coffee
MSFT,Microsoft Corporation`);

    const map = loadVendorAliasIndex(csvPath);

    assert.equal(map.size, 3);
    assert.equal(map.get("AMZN"), "Amazon.com");
    assert.equal(map.get("SBUX"), "Starbucks Coffee");
    assert.equal(map.get("MSFT"), "Microsoft Corporation");
  });

  it("should return empty map for nonexistent file", () => {
    const map = loadVendorAliasIndex(path.join(tempDir, "nonexistent.csv"));
    assert.equal(map.size, 0);
  });

  it("should handle empty CSV", () => {
    const csvPath = path.join(tempDir, "empty.csv");
    fs.writeFileSync(csvPath, "");

    const map = loadVendorAliasIndex(csvPath);
    assert.equal(map.size, 0);
  });

  it("should handle CSV with only headers", () => {
    const csvPath = path.join(tempDir, "headers-only.csv");
    fs.writeFileSync(csvPath, "expensify_merchant,qb_vendor\n");

    const map = loadVendorAliasIndex(csvPath);
    assert.equal(map.size, 0);
  });

  it("should skip blank lines", () => {
    const csvPath = path.join(tempDir, "blanks.csv");
    fs.writeFileSync(csvPath, `expensify_merchant,qb_vendor
AMZN,Amazon.com

SBUX,Starbucks Coffee
`);

    const map = loadVendorAliasIndex(csvPath);
    assert.equal(map.size, 2);
  });

  it("should trim whitespace", () => {
    const csvPath = path.join(tempDir, "whitespace.csv");
    fs.writeFileSync(csvPath, `expensify_merchant,qb_vendor
  AMZN  ,  Amazon.com  
SBUX,Starbucks Coffee`);

    const map = loadVendorAliasIndex(csvPath);
    assert.equal(map.get("AMZN"), "Amazon.com");
  });

  it("should skip invalid rows", () => {
    const csvPath = path.join(tempDir, "invalid.csv");
    fs.writeFileSync(csvPath, `expensify_merchant,qb_vendor
AMZN,Amazon.com
,MissingExpensify
NoQBVendor,
SBUX,Starbucks Coffee`);

    const map = loadVendorAliasIndex(csvPath);
    assert.equal(map.size, 2);
    assert(map.has("AMZN"));
    assert(map.has("SBUX"));
    assert(!map.has(""));
    assert(!map.has("NoQBVendor"));
  });
});