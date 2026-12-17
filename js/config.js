// Default connection settings. Edit these, or change them at runtime in the
// "Connection" tab (saved in the browser's localStorage).
export const DEFAULTS = {
  API_BASE: 'http://localhost:8000/api', // REST base URL of your backend
  WS_URL: 'ws://localhost:8000/ws',      // WebSocket for live updates ('' = use polling only)
  AUTH_TOKEN: '',                        // sent as "Authorization: Bearer <token>" if set
  POLL_MS: 5000                          // polling interval when WebSocket is not connected
};

const KEY = 'venue-console-conn';

export function getConn() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...DEFAULTS }; }
}

export function saveConn(c) {
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* storage unavailable */ }
}
