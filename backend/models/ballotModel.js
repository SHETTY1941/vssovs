'use strict';
/** The ballot boxes of the election in context. One row per mark, no link to the voter. */
const { scalar } = require('./db');
const { currentElectionId: E } = require('../utils/electionContext');

const count = () => scalar('SELECT COUNT(*) AS c FROM ballots WHERE election_id = ?', [E()]);
const onlineCount = () => scalar('SELECT COUNT(*) AS c FROM online_ballots WHERE election_id = ?', [E()]);

module.exports = { count, onlineCount };
