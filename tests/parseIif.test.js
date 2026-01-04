// tests/parseIif.test.js
import { parseIif } from "../src/parseIif.js";
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

describe("IIF Parser", () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "test-"));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("should parse basic IIF structure", () => {
    const iifPath = path.join(tempDir, "test.iif");
    fs.writeFileSync(iifPath, `!ACCNT\tNAME\tACCNTTYPE
ACCNT\tChecking\tBANK
ACCNT\tSavings\tBANK`);

    const { headers, rows } = parseIif(iifPath);

    assert.deepEqual(headers.ACCNT, ["NAME", "ACCNTTYPE"]);
    assert.equal(rows.ACCNT.length, 2);
    assert.equal(rows.ACCNT[0].NAME, "Checking");
    assert.equal(rows.ACCNT[1].ACCNTTYPE, "BANK");
  });

  it("should handle multiple record types", () => {
    const iifPath = path.join(tempDir, "multi.iif");
    fs.writeFileSync(iifPath, `!ACCNT\tNAME\tACCNTTYPE
ACCNT\tChecking\tBANK
!VEND\tNAME\tADDR1
VEND\tAmazon\t123 Main St`);

    const { rows } = parseIif(iifPath);

    assert.equal(rows.ACCNT.length, 1);
    assert.equal(rows.VEND.length, 1);
    assert.equal(rows.VEND[0].NAME, "Amazon");
  });

  it("should handle empty fields", () => {
    const iifPath = path.join(tempDir, "empty.iif");
    fs.writeFileSync(iifPath, `!ACCNT\tNAME\tDESC
ACCNT\tChecking\t
ACCNT\t\tSavings Account`);

    const { rows } = parseIif(iifPath);

    assert.equal(rows.ACCNT[0].DESC, "");
    assert.equal(rows.ACCNT[1].NAME, "");
  });

  it("should skip records without headers", () => {
    const iifPath = path.join(tempDir, "noheader.iif");
    fs.writeFileSync(iifPath, `ORPHAN\tData\tHere
!ACCNT\tNAME
ACCNT\tChecking`);

    const { rows } = parseIif(iifPath);

    assert(!rows.ORPHAN);
    assert.equal(rows.ACCNT.length, 1);
  });
});