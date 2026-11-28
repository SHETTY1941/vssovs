'use strict';
/**
 * PHP's session_regenerate_id(true) issues a new session ID, deletes the old
 * one and KEEPS the data. express-session's regenerate() empties the data, so
 * this helper carries it across. Used at every privilege change, as before:
 * officer sign-in, voter sign-in, after a vote, and when a ballot is abandoned.
 */
function regenerateKeep(req) {
  const keep = { ...req.session };
  delete keep.cookie;
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      Object.assign(req.session, keep);
      return resolve();
    });
  });
}

/** unset($_SESSION['voterid'], $_SESSION['voter_row'], $_SESSION['voter_name']) */
function clearVoter(req) {
  delete req.session.voterid;
  delete req.session.voter_row;
  delete req.session.voter_name;
  delete req.session.voter_election;
}

function save(req) {
  return new Promise((resolve, reject) => req.session.save((e) => (e ? reject(e) : resolve())));
}

module.exports = { regenerateKeep, clearVoter, save };
