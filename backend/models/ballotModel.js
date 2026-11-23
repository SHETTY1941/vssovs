'use strict';
/** The ballot box. One row per mark, with no link back to the voter. */
const { scalar } = require('./db');

const count = () => scalar('SELECT COUNT(*) AS c FROM ballots');

module.exports = { count };
