// tests/csv.test.js
import { parseCsv } from "../src/csv.js";
import { describe, it } from "node:test";
import assert from "node:assert";

describe("CSV Parser", () => {
  it("should parse basic CSV", () => {
    const csv = `Name,Age,City
John,30,NYC
Jane,25,LA`;
    const { headers, records } = parseCsv(csv);
    
    assert.deepEqual(headers, ["Name", "Age", "City"]);
    assert.equal(records.length, 2);
    assert.equal(records[0].Name, "John");
    assert.equal(records[1].City, "LA");
  });

  it("should handle quoted fields with commas", () => {
    const csv = `Name,Description
John,"Hello, World"
Jane,"Foo, Bar, Baz"`;
    const { headers, records } = parseCsv(csv);
    
    assert.equal(records[0].Description, "Hello, World");
    assert.equal(records[1].Description, "Foo, Bar, Baz");
  });

  it("should handle escaped quotes", () => {
    const csv = `Name,Quote
John,"He said ""Hello"""`;
    const { headers, records } = parseCsv(csv);
    
    assert.equal(records[0].Quote, 'He said "Hello"');
  });

  it("should handle empty fields", () => {
    const csv = `A,B,C
1,,3
,2,`;
    const { headers, records } = parseCsv(csv);
    
    assert.equal(records[0].B, "");
    assert.equal(records[1].A, "");
    assert.equal(records[1].C, "");
  });

  it("should handle CRLF line endings", () => {
    const csv = "A,B\r\n1,2\r\n3,4";
    const { headers, records } = parseCsv(csv);
    
    assert.equal(records.length, 2);
    assert.equal(records[0].A, "1");
  });

  it("should return empty arrays for empty input", () => {
    const { headers, records } = parseCsv("");
    
    assert.deepEqual(headers, []);
    assert.deepEqual(records, []);
  });

  it("should trim whitespace from headers", () => {
    const csv = " Name , Age , City \nJohn,30,NYC";
    const { headers, records } = parseCsv(csv);
    
    assert.deepEqual(headers, ["Name", "Age", "City"]);
  });

  it("should trim whitespace from fields", () => {
    const csv = "Name,Age\n John , 30 ";
    const { headers, records } = parseCsv(csv);
    
    assert.equal(records[0].Name, "John");
    assert.equal(records[0].Age, "30");
  });
});