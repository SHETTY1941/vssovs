'use strict';
/**
 * Which election a request is about, carried through the request with
 * AsyncLocalStorage so every model query can be scoped to it.
 *
 * currentElectionId() THROWS when no election was set: a query that forgot
 * its scope fails loudly instead of touching another election's data.
 */
const { AsyncLocalStorage } = require('async_hooks');

const als = new AsyncLocalStorage();

function currentElectionId() {
  const store = als.getStore();
  if (!store || !store.electionId) {
    throw Object.assign(new Error('No election in context'), { code: 'NO_ELECTION_CONTEXT' });
  }
  return store.electionId;
}

function hasElection() {
  const store = als.getStore();
  return Boolean(store && store.electionId);
}

/** Run fn with `electionId` as the current election. */
function withElection(electionId, fn) {
  return als.run({ electionId: Number(electionId), cache: {} }, fn);
}

/** Per-request memo (e.g. the election row), dropped when the election changes. */
function cache() {
  const store = als.getStore();
  return store ? store.cache : {};
}

module.exports = { currentElectionId, hasElection, withElection, cache };
