// src/parseTag.js
// Tag format: PaymentMethod:Class:Customer
// Escaped colons (\:) are literal colons inside tokens.

export function parseTag(tagRaw) {
  const s = String(tagRaw ?? '').trim();
  if (!s) return { paymentMethod: '', qbClassRaw: '', customerJob: '' };

  const parts = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const prev = s[i - 1];
    if (c === ':' && prev !== '\\') {
      parts.push(cur);
      cur = '';
      continue;
    }
    cur += c;
  }
  parts.push(cur);

  const [paymentMethod = '', qbClassRaw = '', customerJob = ''] =
    parts.map(x => x.replace(/\\:/g, ':').trim());

  return { paymentMethod, qbClassRaw, customerJob };
}
