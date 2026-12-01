// Deck import/export. Handles tab, comma and semicolon separated text with quoted
// fields, an optional header row, and a tags column. No dependencies.

const FRONT_HEADERS = /^(front|question|term|word|prompt|q)$/i;
const BACK_HEADERS = /^(back|answer|definition|meaning|translation|a)$/i;

function detectDelimiter(line) {
  const counts = {
    '\t': (line.match(/\t/g) || []).length,
    ',': (line.match(/,/g) || []).length,
    ';': (line.match(/;/g) || []).length,
  };
  let best = '\t';
  let bestCount = -1;
  for (const [d, n] of Object.entries(counts)) {
    if (n > bestCount) { best = d; bestCount = n; }
  }
  // Tab is the safest default when nothing separates anything.
  return bestCount > 0 ? best : '\t';
}

/** Split one delimited line into fields, honouring "quoted, fields" and "" escapes. */
export function splitLine(line, delimiter) {
  const fields = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { field += '"'; i += 1; } else { inQuotes = false; }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      fields.push(field);
      field = '';
    } else {
      field += ch;
    }
  }
  fields.push(field);
  return fields.map((f) => f.trim());
}

function splitTags(value) {
  if (!value) return [];
  return [...new Set(value.split(/[,;]+|\s{2,}/).map((t) => t.trim()).filter(Boolean))];
}

/**
 * Parse pasted or uploaded deck text.
 * Returns { cards, errors, duplicates, delimiter, header, lineCount }.
 * cards: [{ front, back, tags }]
 * errors: [{ line, reason }]
 */
export function parseDeck(text) {
  const raw = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = raw.split('\n');
  const firstIndex = lines.findIndex((l) => l.trim() !== '');
  if (firstIndex === -1) {
    return { cards: [], errors: [], duplicates: 0, delimiter: '\t', header: false, lineCount: 0 };
  }
  const delimiter = detectDelimiter(lines[firstIndex]);
  const rows = [];
  for (let i = firstIndex; i < lines.length; i += 1) {
    if (lines[i].trim() === '') continue;
    rows.push({ line: i + 1, fields: splitLine(lines[i], delimiter) });
  }

  let header = false;
  if (rows.length) {
    const f = rows[0].fields;
    if (f.length >= 2 && FRONT_HEADERS.test(f[0]) && BACK_HEADERS.test(f[1])) {
      header = true;
      rows.shift();
    }
  }

  const cards = [];
  const errors = [];
  const seen = new Set();
  let duplicates = 0;

  for (const row of rows) {
    const [front = '', back = '', tags = ''] = row.fields;
    if (!front && !back) {
      errors.push({ line: row.line, reason: 'empty row' });
      continue;
    }
    if (!front) {
      errors.push({ line: row.line, reason: 'missing front' });
      continue;
    }
    if (!back) {
      errors.push({ line: row.line, reason: 'missing back' });
      continue;
    }
    const key = front.toLowerCase();
    if (seen.has(key)) { duplicates += 1; continue; }
    seen.add(key);
    cards.push({ front, back, tags: splitTags(tags) });
  }

  return { cards, errors, duplicates, delimiter, header, lineCount: rows.length };
}

function quoteField(value, delimiter) {
  const v = String(value ?? '');
  if (v.includes('"') || v.includes('\n') || v.includes(delimiter)) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

/** Export cards as tab separated text that Anki and this app both read. */
export function exportDeck(cards, delimiter = '\t') {
  const rows = [['Front', 'Back', 'Tags'].join(delimiter)];
  for (const c of cards) {
    rows.push([quoteField(c.front, delimiter), quoteField(c.back, delimiter), quoteField((c.tags || []).join(', '), delimiter)].join(delimiter));
  }
  return rows.join('\n') + '\n';
}
