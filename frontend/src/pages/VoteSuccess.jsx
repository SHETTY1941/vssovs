/**
 * Confirmation (votesuccess.php): an ink stamp and a chime, then back to a
 * clean screen for the next voter. Deliberately shows no names, choices or
 * counts — only that the vote is in.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Loading from '../components/Loading.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';
import { playVoteRecorded } from '../services/sound.js';
import { useApp } from '../context/AppContext.jsx';

const RETURN_AFTER_S = 20;

function Stamp() {
  return (
    <div className="stamp stamp--press" aria-hidden="true">
      <svg viewBox="0 0 168 168">
        <circle className="stamp__ring" cx="84" cy="84" r="78" />
        <circle className="stamp__ring-inner" cx="84" cy="84" r="66" />
        <path className="stamp__tick" d="M52 86l22 22 44-48" />
        <text className="stamp__word" x="84" y="140" textAnchor="middle">VOTED</text>
      </svg>
    </div>
  );
}

export default function VoteSuccess() {
  useTitle('Vote recorded');
  const api = useApi();
  const navigate = useNavigate();
  const [recorded, setRecorded] = useState(false);
  const { t } = useApp();
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return; // the confirmation can be read only once
    asked.current = true;
    api('GET', '/api/vote/receipt').then((r) => {
      if (r.ok && r.data.receipt) {
        setRecorded(true);
        playVoteRecorded();
      }
    });
  }, [api]);

  useEffect(() => {
    const t = setTimeout(() => navigate('/'), RETURN_AFTER_S * 1000);
    return () => clearTimeout(t);
  }, [navigate]);

  return (
    <Layout nav="none">
      <div className="page--narrow" style={{ margin: '0 auto' }}>
        {!recorded ? <Loading /> : (
          <div className="receipt" role="status">
            <Stamp />
            <h1>{t('Your vote has been recorded')}</h1>
            <p>{t('success.body')}</p>
            <Link className="btn btn--big" to="/">{t('Finish')}</Link>
            <div className="receipt__timer" aria-hidden="true">
              <span style={{ animationDuration: `${RETURN_AFTER_S}s` }} />
            </div>
          </div>
        )}
        <p className="muted" style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '.95rem' }}>
          {t('Please hand the device back to the officer at the desk.')}
        </p>
      </div>
    </Layout>
  );
}
