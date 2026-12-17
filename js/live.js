// Live updates over WebSocket with automatic reconnect (exponential backoff).
// While the socket is down, app.js falls back to polling the REST API.
import { getConn } from './config.js';

export function connectLive({ onMessage, onStatus }) {
  let ws = null, retry = 0, timer = null, closed = false;

  function open() {
    const c = getConn();
    if (!c.WS_URL) { onStatus('off'); return; }
    let url = c.WS_URL;
    if (c.AUTH_TOKEN) url += (url.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(c.AUTH_TOKEN);
    onStatus('connecting');
    try { ws = new WebSocket(url); } catch { schedule(); return; }
    ws.onopen = () => { retry = 0; onStatus('live'); };
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      onMessage(m);
    };
    ws.onclose = () => { ws = null; if (!closed) schedule(); };
    ws.onerror = () => { try { ws && ws.close(); } catch {} };
  }

  function schedule() {
    onStatus('down');
    const wait = Math.min(30000, 1000 * 2 ** retry++);
    clearTimeout(timer);
    timer = setTimeout(open, wait);
  }

  open();
  return {
    close() { closed = true; clearTimeout(timer); ws && ws.close(); },
    restart() { closed = false; retry = 0; clearTimeout(timer); if (ws) { ws.onclose = null; ws.close(); } open(); }
  };
}
