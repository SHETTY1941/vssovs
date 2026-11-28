/**
 * "Scan the QR code" (the html5-qrcode block in voterlogin.php).
 * Cameras need a secure context; on plain http over the LAN the browser
 * refuses, so say so instead of failing silently. Typing the code always works.
 */
import { useEffect, useRef, useState } from 'react';

export default function QrScanner({ onCode, t = (x) => x }) {
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState('Point the card at the camera.');
  const [disabled, setDisabled] = useState(false);
  const scanner = useRef(null);

  useEffect(() => () => {
    if (scanner.current) scanner.current.stop().catch(() => {});
  }, []);

  async function start() {
    setOpen(true);
    setDisabled(true);
    const cameraAllowed = window.isSecureContext || ['localhost', '127.0.0.1'].includes(window.location.hostname);
    if (!cameraAllowed) {
      setHint('The camera only works over https, or on localhost. Type the code instead.');
      return;
    }
    let Html5Qrcode;
    try {
      ({ Html5Qrcode } = await import('html5-qrcode'));
    } catch {
      setHint('The scanner library did not load. Type the code instead.');
      return;
    }
    try {
      scanner.current = new Html5Qrcode('preview');
      let done = false;
      await scanner.current.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: 240 },
        (text) => {
          if (done) return;
          done = true;
          const s = scanner.current;
          scanner.current = null;
          s.stop().catch(() => {}).finally(() => onCode(text.trim()));
        },
        () => {} // ignore per-frame decode misses
      );
      setHint('Point the card at the camera.');
    } catch {
      setHint('Could not open the camera. Type the code instead.');
      setDisabled(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn--quiet btn--block" onClick={start} disabled={disabled}>{t('Scan the QR code')}</button>
      <div className="scanner" hidden={!open}>
        <div id="preview" />
        <p className="hint" style={{ textAlign: 'center', margin: '.75rem 0 0' }}>{t(hint)}</p>
      </div>
    </>
  );
}
