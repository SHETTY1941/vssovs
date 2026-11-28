/** Printable QR voter cards (generateQR.php). */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../layouts/Layout.jsx';
import Loading from '../components/Loading.jsx';
import { Notice } from '../components/Notices.jsx';
import { useApi } from '../hooks/useApi.js';
import { useTitle } from '../hooks/useTitle.js';
import { useApp } from '../context/AppContext.jsx';
import { downloadCardSheets, downloadSingleCard } from '../services/pdf.js';

export default function VoterCards() {
  useTitle('Voter cards');
  const api = useApi();
  const { meta } = useApp();
  const [data, setData] = useState(null);
  const [which, setWhich] = useState('all');
  const [nameMode, setNameMode] = useState('en');
  const [needle, setNeedle] = useState('');
  const [building, setBuilding] = useState(0);

  useEffect(() => {
    api('GET', '/api/admin/cards').then((r) => r.ok && setData(r.data));
  }, [api]);

  async function bulk() {
    const list = which === 'notvoted' ? data.voters.filter((v) => !v.isvoted) : data.voters;
    if (!list.length) { window.alert('No voters match that choice.'); return; }
    setBuilding(list.length);
    try {
      await downloadCardSheets(meta.appName, list, nameMode);
    } catch {
      window.alert('The PDF could not be built. Reload the page and try again.');
    } finally {
      setBuilding(0);
    }
  }

  async function single() {
    const n = needle.trim().toLowerCase();
    if (!n) { window.alert('Type a voter ID or name.'); return; }
    const voter = data.voters.find((v) => v.voterid.toLowerCase() === n || v.name.toLowerCase() === n);
    if (!voter) { window.alert(`No voter matches “${n}”.`); return; }
    await downloadSingleCard(meta.appName, voter, nameMode);
  }

  const bad = data ? data.unprintable : [];

  return (
    <Layout nav="admin">
      <h1 className="page-title">Voter cards</h1>
      {!data ? <Loading /> : (
        <>
          {bad.length > 0 && (
            <Notice type="warn">
              <strong>{bad.length} {bad.length === 1 ? 'name will not print correctly' : 'names will not print correctly'}.</strong>{' '}
              The card PDF can only draw Latin letters, so these names come out as unreadable
              symbols. The QR code and access code still work — only the printed name is affected.
              Add a Latin spelling to the roll if the card needs to be readable.
              <ul className="tight">
                {bad.slice(0, 12).map((v) => <li key={v.voterid}><span className="mono">{v.voterid}</span> — {v.name}</li>)}
                {bad.length > 12 && <li>{bad.length - 12} more.</li>}
              </ul>
            </Notice>
          )}
          <p className="page-lede">Each card carries a QR code and a printed access code. That code is what lets someone vote, so treat the printed sheets like ballot papers.</p>

          {data.voters.length === 0 ? (
            <div className="panel"><div className="empty">There is no one on the roll yet. <Link to="/admin/voters">Add voters</Link> first.</div></div>
          ) : (
            <>
              <div className="panel">
                <div className="panel__head">
                  <h2>Print every card</h2>
                  <span className="mono muted">{data.voters.length} voters</span>
                </div>
                <div className="field" style={{ maxWidth: 320, marginBottom: '1rem' }}>
                  <label htmlFor="nameMode">Name on the cards</label>
                  <select id="nameMode" value={nameMode} onChange={(e) => setNameMode(e.target.value)}>
                    <option value="en">English</option>
                    <option value="te">Telugu (English if no Telugu name)</option>
                    <option value="both">English and Telugu</option>
                  </select>
                  <span className="hint">
                    {data.voters.filter((v) => v.name_local).length} of {data.voters.length} voters have a Telugu name on the roll.
                    The choice also applies to single cards below.
                  </span>
                </div>
                <div className="field" style={{ maxWidth: 320 }}>
                  <label htmlFor="whichSet">Who to include</label>
                  <select id="whichSet" value={which} onChange={(e) => setWhich(e.target.value)}>
                    <option value="all">Everyone on the roll</option>
                    <option value="notvoted">Only those who have not voted</option>
                  </select>
                </div>
                <div className="btn-row" style={{ marginTop: '1.25rem' }}>
                  <button type="button" className="btn" onClick={bulk} disabled={building > 0}>
                    {building ? `Building ${building} cards…` : 'Download the card sheets (PDF)'}
                  </button>
                </div>
                <p className="hint" style={{ marginTop: '.75rem' }}>Two cards per row at ID-card size. Cut along the printed borders.</p>
              </div>

              <div className="panel">
                <div className="panel__head"><h2>Reprint one card</h2></div>
                <div className="btn-row">
                  <input type="text" aria-label="Voter ID or name" placeholder="Voter ID or name" style={{ maxWidth: 280 }}
                    list="voterList" value={needle} onChange={(e) => setNeedle(e.target.value)} />
                  <datalist id="voterList">
                    {data.voters.map((v) => <option key={v.voterid} value={v.voterid}>{v.name}</option>)}
                  </datalist>
                  <button type="button" className="btn btn--quiet" onClick={single}>Download one card</button>
                </div>
                <p className="hint" style={{ marginTop: '.75rem' }}>
                  If a card is lost, issue a fresh access code from the <Link to="/admin/voters">voters page</Link> first — the old card then stops working.
                </p>
              </div>
            </>
          )}
        </>
      )}
    </Layout>
  );
}
