/** Confirmation (votesuccess.php), then back to a clean screen for the next voter. */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Loading from '../components/Loading.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';

export default function VoteSuccess() {
  useTitle('Vote recorded');
  const api = useApi();
  const navigate = useNavigate();
  const [receipt, setReceipt] = useState(null);
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return; // the receipt can be read only once
    asked.current = true;
    api('GET', '/api/vote/receipt').then((r) => { if (r.ok && r.data.receipt) setReceipt(r.data.receipt); });
  }, [api]);

  useEffect(() => {
    const t = setTimeout(() => navigate('/'), 20000);
    return () => clearTimeout(t);
  }, [navigate]);

  return (
    <Layout nav="none">
      <div className="page--narrow" style={{ margin: '0 auto' }}>
        {!receipt ? <Loading /> : (
          <div className="receipt">
            <div className="receipt__mark">
              <svg viewBox="0 0 24 24"><path d="M20.3 5.7a1.6 1.6 0 0 0-2.3 0L9.4 14.3l-3.4-3.4a1.6 1.6 0 1 0-2.3 2.3l4.6 4.6a1.6 1.6 0 0 0 2.3 0l9.7-9.7a1.6 1.6 0 0 0 0-2.4z" /></svg>
            </div>
            <h1>Your vote is in the box</h1>
            <p>
              {receipt.marks === 1 ? 'One mark was' : `${receipt.marks} marks were`} recorded
              {receipt.name ? `, ${receipt.name}` : ''}. Your ballot is stored without
              your name attached to it, so no one can see how you voted.
            </p>
            <Link className="btn" to="/">Finish</Link>
          </div>
        )}
        <p className="muted" style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '.9rem' }}>
          Please hand the device back to the officer at the desk.
        </p>
      </div>
    </Layout>
  );
}
