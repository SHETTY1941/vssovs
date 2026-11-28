'use strict';
/**
 * CSV import for the electoral roll.
 *
 * parseCsv() follows PHP's fgetcsv($h, 0, ',', '"', '\\') closely, because the
 * original import was tested against files as Excel saves them: a byte-order
 * mark, CRLF endings, quoted commas, blank lines, accents, duplicates.
 */

/** Split CSV text into rows of fields, like repeated fgetcsv() calls. */
function parseCsv(text) {
  const rowsOut = [];
  let i = 0;
  const n = text.length;

  while (i < n) {
    const row = [];
    let endOfRow = false;

    while (!endOfRow) {
      // A quoted field may be preceded by spaces or tabs, which fgetcsv drops.
      let j = i;
      while (j < n && (text[j] === ' ' || text[j] === '\t')) j++;

      let field = '';
      if (j < n && text[j] === '"') {
        i = j + 1;
        for (;;) {
          if (i >= n) break; // unterminated quote: take what we have
          const ch = text[i];
          if (ch === '\\' && text[i + 1] === '"') { field += '\\"'; i += 2; continue; }
          if (ch === '"') {
            if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
            i += 1; // closing quote
            break;
          }
          field += ch;
          i += 1;
        }
        // Anything after the closing quote up to the delimiter is kept.
        while (i < n && text[i] !== ',' && text[i] !== '\n' && !(text[i] === '\r' && text[i + 1] === '\n')) {
          field += text[i];
          i += 1;
        }
      } else {
        while (i < n && text[i] !== ',' && text[i] !== '\n' && !(text[i] === '\r' && text[i + 1] === '\n')) {
          field += text[i];
          i += 1;
        }
      }
      row.push(field);

      if (i >= n) { endOfRow = true; break; }
      if (text[i] === ',') { i += 1; continue; }
      if (text[i] === '\r') i += 2; else i += 1; // line ending
      endOfRow = true;
    }
    // fgetcsv strips a trailing CR left on the last field of a line.
    if (row.length) row[row.length - 1] = row[row.length - 1].replace(/\r$/, '');
    rowsOut.push(row);
  }
  return rowsOut;
}

/** Decode the upload. Invalid UTF-8 is reported so those rows can be skipped,
 *  as MySQL's strict mode refused them in the PHP version. */
function decode(buffer) {
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(buffer), invalid: false };
  } catch {
    return { text: new TextDecoder('utf-8').decode(buffer), invalid: true };
  }
}

const HEADER_NAMES = ['voterid', 'voter id', 'voter_id', 'id'];
const GENDERS = ['Male', 'Female', 'Other'];

function ucfirst(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Turn the file into candidate roll rows, applying managevoter.php's rules.
 * Returns { rows: [{voterid,name,gender,email,phone}], skipped }.
 */
function rollRows(buffer) {
  const { text, invalid } = decode(buffer);
  const parsed = parseCsv(text);
  const out = [];
  let skipped = 0;

  parsed.forEach((row, idx) => {
    const line = idx + 1;

    // Excel writes a UTF-8 byte-order mark before the first character.
    if (line === 1 && row.length) row[0] = row[0].replace(/^\uFEFF/, '');

    // Skip the header whichever way it is spelled.
    if (line === 1) {
      const first = (row[0] || '').trim().toLowerCase();
      if (HEADER_NAMES.includes(first)) return;
    }

    // A blank line between rows is not a person.
    if (row.every((f) => f.trim() === '')) return;

    const voterid = (row[0] || '').trim();
    const name = (row[1] || '').trim();
    if (voterid === '' || name === '') { skipped += 1; return; }

    let gender = ucfirst(String(row[2] === undefined ? 'Other' : row[2]).trim().toLowerCase());
    if (!GENDERS.includes(gender)) gender = 'Other';
    const email = (row[3] || '').trim();
    const phone = (row[4] || '').trim();
    const name_local = (row[5] || '').trim(); // optional: the name in Telugu

    if (invalid && [voterid, name, email, phone, name_local].some((f) => f.includes('\uFFFD'))) {
      skipped += 1; // not valid UTF-8: the database would refuse it
      return;
    }
    out.push({ voterid, name, gender, email, phone, name_local });
  });

  return { rows: out, skipped };
}

module.exports = { parseCsv, rollRows };
