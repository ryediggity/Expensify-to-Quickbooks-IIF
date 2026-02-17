import fs from 'fs';

export function parseIif(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');

  const lines = raw.split(/\r?\n/).filter(Boolean);

  const headers = {};
  const rows = {};

  for (const line of lines) {
    const cols = line.split('\t');
    const tag = cols[0];

    if (!tag) continue;

    if (tag.startsWith('!')) {
      const cleanTag = tag.slice(1);
      headers[cleanTag] = cols.slice(1);
      continue;
    }

    const h = headers[tag];
    if (!h) continue;

    const obj = {};
    for (let i = 0; i < h.length; i++) {
      obj[h[i]] = cols[i + 1] ?? '';
    }

    if (!rows[tag]) rows[tag] = [];
    rows[tag].push(obj);
  }

  return { headers, rows };
}
