'use strict';
/**
 * Voter cards (generateQR.php). Admin-only: the QR code carries each voter's
 * secret access code, so this reply is the credentials for the whole roll.
 */
const voters = require('../models/voterModel');
const { asyncHandler } = require('../utils/http');

const cards = asyncHandler(async (req, res) => {
  const rows = await voters.forCards();
  const voterData = rows.map((r) => ({
    voterid: r.voterid,
    name: r.name,
    gender: r.gender,
    token: r.qr_token,
    isvoted: Number(r.isvoted),
  }));
  /* The PDF draws with a built-in Latin-1 font: warn about names it cannot print. */
  const unprintable = voterData.filter((v) => /[^\u0000-\u00FF]/u.test(v.name));
  res.set('Cache-Control', 'no-store');
  res.json({ voters: voterData, unprintable });
});

module.exports = { cards };
