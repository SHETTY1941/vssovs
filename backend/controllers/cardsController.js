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
    name_local: r.name_local || '',
    gender: r.gender,
    token: r.qr_token,
    isvoted: Number(r.isvoted),
  }));
  /* Names are drawn by the browser now, so any script prints. This list is
     kept for compatibility and is always empty. */
  const unprintable = [];
  res.set('Cache-Control', 'no-store');
  res.json({ voters: voterData, unprintable });
});

module.exports = { cards };
