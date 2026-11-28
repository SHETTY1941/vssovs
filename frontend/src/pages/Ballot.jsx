/** The ballot paper (voterpanel.php). This is the page a voter actually votes on. */
import { useEffect, useState } from 'react';
import Layout from '../layouts/Layout.jsx';
import Loading from '../components/Loading.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';
import { useApp } from '../context/AppContext.jsx';
import { unlockAudio } from '../services/sound.js';

const Tick = () => (
  <svg viewBox="0 0 24 24"><path d="M20.3 5.7a1.6 1.6 0 0 0-2.3 0L9.4 14.3l-3.4-3.4a1.6 1.6 0 1 0-2.3 2.3l4.6 4.6a1.6 1.6 0 0 0 2.3 0l9.7-9.7a1.6 1.6 0 0 0 0-2.4z" /></svg>
);

export default function Ballot() {
  useTitle('Your ballot');
  const api = useApi();
  const { meta, t } = useApp();
  const [d, setD] = useState(null);
  const [marked, setMarked] = useState([]);
  const [casting, setCasting] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    api('GET', '/api/vote/ballot').then((r) => { if (r.ok) setD(r.data); });
  }, [api]);

  if (!d) {
    return <Layout nav="none"><div className="page--ballot" style={{ margin: '0 auto' }}><Loading /></div></Layout>;
  }

  const max = d.maxChoices;
  const single = max === 1;
  const full = !single && marked.length >= max;

  function toggle(id) {
    if (single) { setMarked([id]); return; }
    setMarked((m) => (m.includes(id) ? m.filter((x) => x !== id) : m.length >= max ? m : [...m, id]));
  }

  const nameOf = (id) => d.candidates.find((c) => c.id === id).name;

  /* Confirmation is drawn on the page: the browser's own confirm() dialog
     would knock a voting desk out of full screen. */
  function cast(e) {
    e.preventDefault();
    if (!marked.length || casting) return;
    setConfirming(true);
  }

  async function confirmCast() {
    unlockAudio(); // lets the confirmation screen play its chime
    setConfirming(false);
    setCasting(true); // no double submit
    const r = await api('POST', '/api/vote/cast', { candidate: single ? marked[0] : marked });
    if (!r.redirected) setCasting(false);
  }

  async function leave(e) {
    e.preventDefault();
    await api('POST', '/api/vote/leave', {});
  }

  const counter = single
    ? (marked.length ? t('Marked: {name}', { name: nameOf(marked[0]) }) : t('Nothing marked yet'))
    : t('{k} of {n} marked', { k: marked.length, n: max });

  return (
    <Layout nav="none">
      <div className="page--ballot" style={{ margin: '0 auto' }}>
        {d.candidates.length === 0 ? (
          <div className="panel">
            <div className="empty">{t('no.candidates')}</div>
          </div>
        ) : (
          <>
            <form onSubmit={cast} id="ballotForm">
              <div className="ballot">
                <div className="ballot__head">
                  <div>
                    <span className="eyebrow" style={{ color: 'var(--ink-faint)' }}>{t('Official ballot paper')}</span>
                    <h1>{meta.appName}</h1>
                  </div>
                  <div className="ballot__serial">{d.voter.name}<br /><span className="mono">{d.voter.voterid}</span></div>
                </div>

                <p className="ballot__rule">
                  {single ? t('rule.one') : t('rule.many', { n: max })}
                </p>

                <div className="ballot__list">
                {d.candidates.map((c, i) => {
                  const checked = marked.includes(c.id);
                  return (
                    <label key={c.id} className={`ballot__row${checked ? ' is-marked' : ''}`} htmlFor={`c${c.id}`}>
                      <input
                        type={single ? 'radio' : 'checkbox'}
                        name="candidate"
                        id={`c${c.id}`}
                        value={c.id}
                        checked={checked}
                        disabled={casting || (full && !checked)}
                        onChange={() => toggle(c.id)}
                      />
                      <span className="ballot__no">{i + 1}</span>
                      {c.photoUrl
                        ? <img className="ballot__photo" src={c.photoUrl} alt="" />
                        : <span className="ballot__photo ballot__photo--none" aria-hidden="true">{c.initial}</span>}
                      <span>
                        <span className="ballot__name">{c.name}</span>{' '}
                        <span className="ballot__meta">{c.voterid}</span>
                      </span>
                      <span className="ballot__box" aria-hidden="true"><Tick /></span>
                    </label>
                  );
                })}
                </div>

                <div className="ballot__foot">
                  <span className="ballot__count" aria-live="polite">{counter}</span>
                  <button type="submit" className="btn btn--big" disabled={marked.length === 0 || casting}>
                    {casting ? t('Recording…') : t('Cast my vote')}
                  </button>
                </div>
              </div>
            </form>

            {confirming && (
              <div className="modal" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">
                <div className="modal__box">
                  <h2 id="confirmTitle">{t('Cast your vote for:')}</h2>
                  <ul className="modal__list">
                    {marked.map((id) => <li key={id}>{nameOf(id)}</li>)}
                  </ul>
                  <p className="muted">{t('This cannot be undone.')}</p>
                  <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn--quiet" onClick={() => setConfirming(false)}>{t('Go back')}</button>
                    <button type="button" className="btn btn--big" onClick={confirmCast} autoFocus>{t('Confirm and cast')}</button>
                  </div>
                </div>
              </div>
            )}

            <p style={{ marginTop: '1.5rem', textAlign: 'center' }}>
              <button type="button" className="link-btn" onClick={leave}>{t('Not you? Sign out of this ballot')}</button>
            </p>
          </>
        )}
      </div>
    </Layout>
  );
}
