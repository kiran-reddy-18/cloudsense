// Thin REST client. Every endpoint used by the UI is listed here, so this file
// together with API.md is the contract the backend must implement.
import { getConn } from './config.js';

async function req(method, path, body) {
  const c = getConn();
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (c.AUTH_TOKEN) headers.Authorization = 'Bearer ' + c.AUTH_TOKEN;
  let res;
  try {
    res = await fetch(c.API_BASE.replace(/\/$/, '') + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (e) {
    throw new Error('Cannot reach backend at ' + c.API_BASE);
  }
  if (!res.ok) {
    let msg = res.status + ' ' + res.statusText;
    try { const j = await res.json(); if (j.detail || j.error) msg += ': ' + (j.detail || j.error); } catch {}
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

const q = o => {
  const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== null));
  return s.toString() ? '?' + s : '';
};

export const api = {
  health: () => req('GET', '/health'),

  // Venues and beacons
  venues: () => req('GET', '/venues'),
  createVenue: v => req('POST', '/venues', v),
  updateVenue: (id, v) => req('PUT', `/venues/${encodeURIComponent(id)}`, v),
  deleteVenue: id => req('DELETE', `/venues/${encodeURIComponent(id)}`),
  addBeacon: (venueId, b) => req('POST', `/venues/${encodeURIComponent(venueId)}/beacons`, b),
  removeBeacon: (venueId, beaconId) => req('DELETE', `/venues/${encodeURIComponent(venueId)}/beacons/${encodeURIComponent(beaconId)}`),

  // Counts and presence
  counts: () => req('GET', '/counts'),
  presence: venueId => req('GET', `/venues/${encodeURIComponent(venueId)}/presence`),
  events: (opts = {}) => req('GET', '/events' + q(opts)),
  hourly: (opts = {}) => req('GET', '/stats/hourly' + q(opts)),

  // Scanner
  scanners: () => req('GET', '/scanners'),
  settings: () => req('GET', '/settings'),
  saveSettings: s => req('PUT', '/settings', s),

  // Notifications
  audienceSize: aud => req('POST', '/notifications/audience-size', aud),
  sendNotification: n => req('POST', '/notifications', n),
  notifications: (opts = {}) => req('GET', '/notifications' + q(opts)),
  cancelNotification: id => req('DELETE', `/notifications/${encodeURIComponent(id)}`),
  rules: () => req('GET', '/rules'),
  saveRule: (id, r) => req('PUT', `/rules/${encodeURIComponent(id)}`, r)
};
