'use strict';
const { one, scalar, run } = require('./db');

const count = (conn) => scalar('SELECT COUNT(*) AS c FROM admin', [], conn);
const findByName = (name) => one('SELECT id, name, password FROM admin WHERE name = ? LIMIT 1', [name]);
const create = (name, hash, conn, role = 'officer') => run('INSERT INTO admin (name, password, role) VALUES (?, ?, ?)', [name, hash, role], conn);
const updatePassword = (id, hash) => run('UPDATE admin SET password = ? WHERE id = ?', [hash, id]);

module.exports = { count, findByName, create, updatePassword };
