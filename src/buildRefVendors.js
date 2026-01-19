import fs from "fs";
import path from "path";
import { parseIif } from "./parseIif.js";

const IN = "G:/My Drive/stuff to work on/biz/Expensify/dictionaries/vendors list 2jan26.iif";
const OUT = path.join("src", "QB reference files", "vendors.json");

const { rows } = parseIif(IN);

// QuickBooks vendors usually live under VEND tag
const vendors = (rows["VEND"] || []).map(v => ({
  name: (v["NAME"] || "").trim(),
  active: ((v["INACTIVE"] || "").toString().trim() !== "Y")
}));

if (!vendors.length) {
  console.error("ERROR: No VEND records found. Check IIF file.");
  process.exit(1);
}

const names = vendors.map(x => x.name.toLowerCase());
const dupes = names.filter((x, i) => names.indexOf(x) !== i);
if (dupes.length) {
  console.warn("WARNING: Duplicate vendor names:", [...new Set(dupes)]);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(vendors, null, 2), "utf8");

console.log(`Wrote ${vendors.length} vendors → ${OUT}`);
