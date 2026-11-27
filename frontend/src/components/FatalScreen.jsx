/**
 * The plain stop pages db.php showed when the system cannot run at all.
 * Deliberately unstyled apart from a few inline rules, as before.
 */
import { Link } from 'react-router-dom';

const box = {
  font: '16px/1.6 system-ui, sans-serif', maxWidth: '34rem', margin: '4rem auto',
  padding: '0 1.5rem', color: '#16182b',
};

export default function FatalScreen({ error }) {
  if (error.code === 'NOT_SETUP') {
    return (
      <div style={box}>
        <h1 style={{ fontSize: '1.4rem' }}>Not set up yet</h1>
        <p>The election database has not been created.</p>
        <p>
          <Link to="/setup" style={{ color: '#5b2a86' }}>Run the installer</Link> to create it and register the
          returning officer. It takes one screen.
        </p>
      </div>
    );
  }
  if (error.code === 'DB_DOWN') {
    return (
      <div style={box}>
        <h1 style={{ fontSize: '1.4rem' }}>MySQL is not answering</h1>
        <p>
          On XAMPP, open the control panel and press <strong>Start</strong> next to MySQL.
          If MySQL is already running, check the username and password in <code>.env.local</code>.
        </p>
        <p>
          With Docker, check that the <code>db</code> container is running (<code>docker compose ps</code>),
          then DB_USER and DB_PASS in <code>.env</code>.
        </p>
        {error.data && error.data.detail && (
          <pre style={{ background: '#eef1f6', padding: '.8rem', borderRadius: 4, overflow: 'auto', fontSize: '.85rem' }}>
            {error.data.detail}
          </pre>
        )}
      </div>
    );
  }
  return (
    <div style={box}>
      <h1 style={{ fontSize: '1.4rem' }}>The election server is not answering</h1>
      <p>Check that the backend container is running, then reload this page.</p>
    </div>
  );
}
