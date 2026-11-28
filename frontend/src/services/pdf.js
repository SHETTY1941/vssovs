/**
 * PDFs, built in the browser exactly as the PHP pages' inline scripts did:
 * the marked register, the candidate list, the declaration of the count and
 * the QR voter cards. The libraries are bundled (no CDN), so this still works
 * on a hall network with no internet. They load only when a PDF is asked for.
 */

const VIOLET = [91, 42, 134];

async function libs() {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  return { jsPDF, autoTable };
}

/** "email phone" the way the table cell read, with — for no email. */
export function contact(email, phone) {
  return `${email || '—'} ${phone || ''}`.replace(/\s+/g, ' ').trim();
}

/** Prints the marked register: who is on the roll and who has voted. */
export async function downloadRollPDF(appName, voters) {
  const { jsPDF, autoTable } = await libs();
  const doc = new jsPDF();
  doc.setFontSize(15);
  doc.text(`${appName} — electoral roll`, 105, 15, { align: 'center' });
  doc.setFontSize(9);
  doc.text(new Date().toLocaleString(), 105, 21, { align: 'center' });

  autoTable(doc, {
    head: [['Voter ID', 'Name', 'Gender', 'Contact', 'Voted']],
    body: voters.map((v) => [v.voterid, v.name, v.gender, contact(v.email, v.phone), v.isvoted ? 'YES' : 'NO']),
    startY: 27,
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: VIOLET },
  });
  doc.save('electoral_roll.pdf');
}

function toDataURL(url) {
  return fetch(url, { credentials: 'same-origin' })
    .then((r) => { if (!r.ok) throw new Error('not found'); return r.blob(); })
    .then((blob) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    }));
}

export async function downloadCandidatePDF(appName, candidates) {
  const { jsPDF, autoTable } = await libs();
  const doc = new jsPDF();
  doc.setFontSize(15);
  doc.text(`${appName} — candidates`, 105, 15, { align: 'center' });

  const body = await Promise.all(candidates.map(async (c) => {
    let data = '';
    if (c.photoUrl) {
      try { data = await toDataURL(c.photoUrl); } catch { data = ''; }
    }
    return [{ content: '', image: data }, c.voterid, c.name, c.gender, contact(c.email, c.phone)];
  }));

  autoTable(doc, {
    head: [['Photo', 'Voter ID', 'Name', 'Gender', 'Contact']],
    body,
    startY: 25,
    columnStyles: { 0: { cellWidth: 41 }, 1: { cellWidth: 26 }, 2: { cellWidth: 45 }, 3: { cellWidth: 20 } },
    styles: { fontSize: 9, cellPadding: 3, minCellHeight: 51, valign: 'middle' },
    headStyles: { fillColor: VIOLET },
    didDrawCell: (d) => {
      if (d.section === 'body' && d.column.index === 0 && d.cell.raw && d.cell.raw.image) {
        const w = 35; const h = 45; // passport size, 35 x 45 mm
        const x = d.cell.x + (d.cell.width - w) / 2;
        const y = d.cell.y + (d.cell.height - h) / 2;
        const img = d.cell.raw.image;
        const fmt = img.startsWith('data:image/png') ? 'PNG' : img.startsWith('data:image/webp') ? 'WEBP' : 'JPEG';
        try { doc.addImage(img, fmt, x, y, w, h); } catch { /* unreadable image: leave the cell empty */ }
      }
    },
  });
  doc.save('candidate_list.pdf');
}

export async function downloadResultsPDF(appName, r) {
  const { jsPDF, autoTable } = await libs();
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text(appName, 105, 16, { align: 'center' });
  doc.setFontSize(11);
  doc.text(r.status === 'closed' ? 'Final declaration of the count' : 'Interim count', 105, 23, { align: 'center' });
  doc.setFontSize(9);
  doc.text(`Generated ${new Date().toLocaleString()}`, 105, 29, { align: 'center' });
  doc.setFontSize(10);
  doc.text(
    `Ballots cast: ${r.votedCount} of ${r.totalVoters}   ·   Turnout: ${r.turnout}%   ·   Marks counted: ${r.totalMarks}`,
    105, 37, { align: 'center' }
  );

  autoTable(doc, {
    head: [['Place', 'Candidate', 'Voter ID', 'Votes']],
    body: r.rows.map((x) => [String(x.rank), x.name, x.voterid, String(x.votes)]),
    startY: 44,
    styles: { fontSize: 10, cellPadding: 3 },
    headStyles: { fillColor: VIOLET },
    columnStyles: { 0: { cellWidth: 20, halign: 'center' }, 3: { cellWidth: 25, halign: 'right' } },
  });

  const endY = doc.lastAutoTable.finalY + 20;
  doc.setFontSize(9);
  doc.text('Returning officer: ______________________________', 20, endY);
  doc.text('Date: ____________________', 20, endY + 12);
  doc.save('election_results.pdf');
}

/* ------------------------------------------------------------ voter cards */

const PX_PER_MM = 12; // about 300 dpi for printed names
const NON_LATIN = /[^\u0000-\u00FF]/;

/** PDF fonts cannot shape Telugu (vowel signs and conjuncts), so the browser
 *  draws the name with Noto Sans Telugu onto a canvas, and the PDF gets that image. */
async function teluguReady() {
  try {
    await import('@fontsource/noto-sans-telugu/telugu-700.css');
    await document.fonts.load('700 48px "Noto Sans Telugu"', 'అ');
  } catch { /* falls back to the system font */ }
}

function nameImage(text, maxWidthMm, sizeMm) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const family = '"Noto Sans Telugu", "Atkinson Hyperlegible", system-ui, sans-serif';
  let px = sizeMm * PX_PER_MM;
  const maxPx = maxWidthMm * PX_PER_MM;
  ctx.font = `700 ${px}px ${family}`;
  while (px > 2.6 * PX_PER_MM && ctx.measureText(text).width > maxPx) { px -= 2; ctx.font = `700 ${px}px ${family}`; }
  const w = Math.min(Math.ceil(ctx.measureText(text).width) + 4, maxPx);
  const h = Math.ceil(px * 1.6);
  canvas.width = w; canvas.height = h;
  ctx.font = `700 ${px}px ${family}`;
  ctx.fillStyle = '#141414';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 2, h / 2, maxPx - 4);
  return { data: canvas.toDataURL('image/png'), wMm: w / PX_PER_MM, hMm: h / PX_PER_MM };
}

/** Latin names stay as sharp PDF text; anything else becomes an image. */
function drawName(doc, text, x, y, maxWidthMm, sizePt) {
  if (NON_LATIN.test(text)) {
    const img = nameImage(text, maxWidthMm, sizePt * 0.3528 * 0.95);
    doc.addImage(img.data, 'PNG', x, y - img.hMm * 0.62, img.wMm, img.hMm);
    return;
  }
  let size = sizePt;
  doc.setFontSize(size);
  while (size > 7 && doc.getTextWidth(text) > maxWidthMm) { size -= 0.5; doc.setFontSize(size); }
  if (doc.getTextWidth(text) > maxWidthMm) {
    doc.text(doc.splitTextToSize(text, maxWidthMm).slice(0, 2), x, y - 1.5, { lineHeightFactor: 1.15 });
  } else {
    doc.text(text, x, y);
  }
}

const CARD_W = 85; const CARD_H = 54; const MARGIN = 10; const GUTTER = 8;

/** Draws one ID-card-sized voter card at (x, y). */
async function drawCard(doc, QRCode, election, voter, x, y) {
  const qr = await QRCode.toDataURL(voter.token, { margin: 0, width: 240 });

  doc.setDrawColor(150);
  doc.setLineWidth(0.2);
  doc.rect(x, y, CARD_W, CARD_H);

  // Violet header band
  doc.setFillColor(...VIOLET);
  doc.rect(x, y, CARD_W, 8, 'F');
  doc.setTextColor(255);
  doc.setFontSize(8);
  doc.text(election.toUpperCase(), x + 4, y + 5.4);
  doc.setTextColor(20);

  // QR on the left
  const qrSize = 30;
  doc.addImage(qr, 'PNG', x + 4, y + 12, qrSize, qrSize);

  // Details on the right
  const tx = x + 4 + qrSize + 5;

  /* The name, in the language the officer chose: English, Telugu, or both. */
  const nameSpace = CARD_W - (tx - x) - 4;
  const english = String(voter.name).trim();
  const telugu = String(voter.name_local || '').trim();
  const mode = voter.nameMode || 'en';
  if (mode === 'both' && telugu) {
    drawName(doc, english, tx, y + 15, nameSpace, 9.5);
    drawName(doc, telugu, tx, y + 20.5, nameSpace, 10.5);
  } else {
    drawName(doc, mode === 'te' && telugu ? telugu : english, tx, y + 17, nameSpace, 11);
  }

  doc.setFontSize(8);
  doc.setTextColor(90);
  doc.text(`Voter ID  ${voter.voterid}`, tx, y + 25);

  doc.setTextColor(20);
  doc.setFontSize(7);
  doc.text('ACCESS CODE', tx, y + 31);
  doc.setFontSize(13);
  doc.text(voter.token, tx, y + 37);

  doc.setFontSize(6);
  doc.setTextColor(120);
  doc.text('Scan the code at the polling desk.', x + 4, y + CARD_H - 3);
  doc.setTextColor(20);
}

async function cardLibs() {
  const [{ jsPDF }, QR] = await Promise.all([import('jspdf'), import('qrcode')]);
  return { jsPDF, QRCode: QR.default || QR };
}

/** Two cards per row at ID-card size, A4. */
export async function downloadCardSheets(election, list, nameMode = 'en') {
  const { jsPDF, QRCode } = await cardLibs();
  if (nameMode !== 'en' || list.some((v) => NON_LATIN.test(v.name))) await teluguReady();
  list = list.map((v) => ({ ...v, nameMode }));
  const doc = new jsPDF();
  let x = MARGIN; let y = MARGIN; let col = 0;
  for (const voter of list) {
    if (y + CARD_H > 287) { doc.addPage(); x = MARGIN; y = MARGIN; col = 0; }
    // eslint-disable-next-line no-await-in-loop
    await drawCard(doc, QRCode, election, voter, x, y);
    col += 1;
    if (col === 2) { col = 0; x = MARGIN; y += CARD_H + GUTTER; } else { x += CARD_W + GUTTER; }
  }
  doc.save('voter_cards.pdf');
}

export async function downloadSingleCard(election, voter, nameMode = 'en') {
  const { jsPDF, QRCode } = await cardLibs();
  if (nameMode !== 'en' || NON_LATIN.test(voter.name)) await teluguReady();
  voter = { ...voter, nameMode };
  const doc = new jsPDF();
  await drawCard(doc, QRCode, election, voter, MARGIN, MARGIN);
  doc.save(`${voter.voterid}_card.pdf`);
}

/** The officer's desk card: the desk code as a QR, to unlock and end voting desks. */
export async function downloadDeskCard(election, code) {
  const { jsPDF, QRCode } = await cardLibs();
  const qr = await QRCode.toDataURL(code, { margin: 0, width: 480 });
  const doc = new jsPDF();
  const x = 45; const y = 25; const w = 120; const h = 150;
  doc.setDrawColor(150);
  doc.rect(x, y, w, h);
  doc.setFillColor(...VIOLET);
  doc.rect(x, y, w, 14, 'F');
  doc.setTextColor(255);
  doc.setFontSize(11);
  doc.text(`${election.toUpperCase()} — OFFICER DESK CARD`, x + w / 2, y + 9, { align: 'center' });
  doc.setTextColor(20);
  doc.addImage(qr, 'PNG', x + 25, y + 22, 70, 70);
  doc.setFontSize(18);
  doc.text(code, x + w / 2, y + 104, { align: 'center' });
  doc.setFontSize(9);
  doc.setTextColor(60);
  const lines = doc.splitTextToSize(
    'Unlock: on the voting device choose Start voting, then scan this code. The device goes full screen and becomes a voting desk. '
    + 'End: scan it again at the desk sign-in screen. Paused desk: scan it to resume. '
    + 'Keep this card with the returning officer. Issuing a new desk code makes this card stop working.', w - 16);
  doc.text(lines, x + 8, y + 116);
  doc.save('officer_desk_card.pdf');
}
