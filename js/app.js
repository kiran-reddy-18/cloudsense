import { api } from './api.js';
import { getConn, saveConn } from './config.js';
import { connectLive } from './live.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const time = t => t ? new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '–';
const dateTime = t => t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '–';
const ago = t => {
  if (!t) return '–';
  const s = Math.max(0, Math.round((Date.now() - new Date(t)) / 1000));
  return s < 60 ? s + ' s ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : Math.round(s / 3600) + ' h ago';
};
const sig = r => r == null ? '–' : `<span class="sig"><i><b style="width:${Math.max(0, Math.min(100, (r + 100) / 60 * 100))}%"></b></i>${Math.round(r)} dBm</span>`;
const empty = t => `<div class="empty">${esc(t)}</div>`;
const emptyRow = (cols, t) => `<tr><td colspan="${cols}"><div class="empty">${esc(t)}</div></td></tr>`;

const S = {
  view: 'dashboard', venues: [], counts: {}, feed: [], hourly: [], presence: [], events: [],
  settings: null, scanners: [], rules: [], notifs: [], venueSel: null, liveState: 'connecting',
  lastUpdate: null, backendOk: null
};

/* ---------- toast & banner ---------- */
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 4000); }
function banner(msg) { const b = $('banner'); b.textContent = msg || ''; b.hidden = !msg; }
function setMsg(id, text, err) { const m = $(id); m.textContent = text || ''; m.className = 'msg' + (err ? ' err' : ''); }

/* ---------- connection status ---------- */
function renderConn() {
  const map = {
    live: ['live', 'Live · connected'],
    connecting: ['', 'Connecting…'],
    down: ['poll', 'Live feed reconnecting · polling every ' + getConn().POLL_MS / 1000 + ' s'],
    off: ['poll', 'Polling every ' + getConn().POLL_MS / 1000 + ' s']
  };
  let [cls, txt] = map[S.liveState] || map.connecting;
  if (S.backendOk === false) { cls = 'down'; txt = 'Backend unreachable'; }
  $('connDot').className = 'dot ' + cls;
  $('connTxt').textContent = txt;
}

/* ---------- data loading ---------- */
async function guard(fn, onErr) {
  try { const r = await fn(); S.backendOk = true; banner(''); renderConn(); return r; }
  catch (e) {
    if (/Cannot reach/.test(e.message)) { S.backendOk = false; banner(e.message + '. Check the Connection tab.'); renderConn(); }
    if (onErr) onErr(e); else if (S.backendOk !== false) toast(e.message);
    return null;
  }
}

async function loadVenues() {
  const v = await guard(api.venues);
  if (v) {
    S.venues = v;
    if (!S.venueSel || !v.some(x => x.id === S.venueSel)) S.venueSel = v[0]?.id || null;
    fillVenueSelects();
  }
}
async function loadCounts() {
  const c = await guard(api.counts);
  if (c) { S.counts = Object.fromEntries(c.map(x => [x.venueId, x])); S.lastUpdate = Date.now(); }
}
async function loadFeed() {
  const e = await guard(() => api.events({ limit: 30 }));
  if (e) S.feed = e;
}
async function loadHourly() {
  const vid = $('dHourVenue').value;
  const h = await guard(() => api.hourly({ venueId: vid || undefined, date: localDate() }));
  if (h) S.hourly = h;
}
async function loadVenueDetail() {
  if (!S.venueSel) return;
  const [p, e] = await Promise.all([
    guard(() => api.presence(S.venueSel)),
    guard(() => api.events({ venueId: S.venueSel, limit: 50 }))
  ]);
  if (p) S.presence = p;
  if (e) S.events = e;
}
async function loadScanner() {
  const [s, sc] = await Promise.all([guard(api.settings), guard(api.scanners)]);
  if (s) { S.settings = s; fillSettings(); }
  if (sc) S.scanners = sc;
}
async function loadNotify() {
  const [r, n] = await Promise.all([guard(api.rules), guard(() => api.notifications({ limit: 50 }))]);
  if (r) S.rules = r;
  if (n) S.notifs = n;
  updateReach();
}
function localDate() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

async function refreshView() {
  const v = S.view;
  if (v === 'dashboard') { await Promise.all([loadCounts(), loadFeed(), loadHourly()]); }
  if (v === 'venue') { await Promise.all([loadCounts(), loadVenueDetail()]); }
  if (v === 'notify') { await loadNotify(); }
  if (v === 'scanner') { await loadScanner(); }
  render();
}

/* ---------- rendering ---------- */
function fillVenueSelects() {
  const opts = S.venues.map(v => `<option value="${esc(v.id)}">${esc(v.name)}</option>`).join('');
  for (const id of ['vSel', 'nVenue']) { const s = $(id), cur = s.value; s.innerHTML = opts; s.value = S.venues.some(v => v.id === cur) ? cur : (S.venueSel || ''); }
  const h = $('dHourVenue'), hc = h.value;
  h.innerHTML = '<option value="">All venues</option>' + opts; h.value = hc;
  $('vSel').value = S.venueSel || '';
}

function render() {
  renderConn();
  if (S.view === 'dashboard') renderDashboard();
  if (S.view === 'venue') renderVenue();
  if (S.view === 'notify') renderNotify();
  if (S.view === 'setup') renderSetup();
  if (S.view === 'scanner') renderScanners();
}

function renderDashboard() {
  if (!S.venues.length) {
    $('dTotal').textContent = '–';
    $('dVenues').innerHTML = empty(S.backendOk === false ? 'No data: backend not reachable.' : 'No venues yet. Add one in Venues & beacons.');
  } else {
    let total = 0;
    $('dVenues').innerHTML = S.venues.map(v => {
      const c = S.counts[v.id], n = c?.current ?? 0; total += n;
      const pct = v.capacity ? n / v.capacity * 100 : 0, hot = pct >= (v.alertPercent ?? 90);
      const off = (v.beacons || []).filter(b => b.status !== 'online').length;
      return `<button class="vc${hot ? ' hot' : ''}" data-open="${esc(v.id)}">
        <b>${esc(v.name)}</b><span class="n">${c ? n : '–'}</span>
        <span class="bar"><i style="width:${Math.min(100, pct)}%"></i></span>
        <span class="mute">${Math.round(pct)}% of ${esc(v.capacity)}${c?.todayUnique != null ? ' · ' + esc(c.todayUnique) + ' today' : ''}${off ? ' · ' + off + ' beacon' + (off > 1 ? 's' : '') + ' offline' : ''}</span>
      </button>`;
    }).join('');
    $('dTotal').textContent = total;
  }
  $('dUpdated').textContent = S.lastUpdate ? 'Updated ' + time(S.lastUpdate) : 'Waiting for data';

  // hourly chart: expects [{hour, count}]
  const byHour = Object.fromEntries(S.hourly.map(h => [h.hour, h.count]));
  const hrs = S.hourly.length ? S.hourly.map(h => h.hour) : [];
  if (!hrs.length) { $('dHours').innerHTML = empty('No footfall recorded today yet.'); $('dAxis').innerHTML = ''; }
  else {
    const lo = Math.min(...hrs), hi = Math.max(...hrs, new Date().getHours()), mx = Math.max(1, ...S.hourly.map(h => h.count)), nowH = new Date().getHours();
    const list = []; for (let h = lo; h <= hi; h++) list.push(h);
    $('dHours').innerHTML = list.map(h => `<i class="${h === nowH ? 'now' : ''}" style="height:${((byHour[h] || 0) / mx * 100).toFixed(1)}%" title="${h}:00 · ${byHour[h] || 0} visitors"></i>`).join('');
    const lab = h => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' });
    $('dAxis').innerHTML = `<span>${lab(lo)}</span><span>${lab(hi)}</span>`;
  }

  $('dFeed').innerHTML = S.feed.length ? S.feed.slice(0, 30).map(e => `<li><span class="tag${e.type === 'exit' ? ' exit' : ''}">${e.type === 'exit' ? 'Left' : 'Arrived'}</span><span>${esc(e.label || e.deviceId)} · ${esc(venueName(e.venueId))}</span><span class="mute">${time(e.ts)}</span></li>`).join('') : `<li>${empty('No detections yet.')}</li>`;
}

const venueName = id => S.venues.find(v => v.id === id)?.name || id;

function renderVenue() {
  const v = S.venues.find(x => x.id === S.venueSel);
  if (!v) { $('vStats').innerHTML = empty('Pick a venue, or add one in Venues & beacons.'); $('vPresence').innerHTML = ''; $('vEvents').innerHTML = ''; return; }
  const c = S.counts[v.id] || {}, n = c.current ?? 0, pct = v.capacity ? Math.round(n / v.capacity * 100) : 0;
  const online = (v.beacons || []).filter(b => b.status === 'online').length;
  const appUsers = S.presence.filter(p => p.appUser).length;
  $('vStats').innerHTML = [
    ['Inside now', c.current ?? '–', pct >= (v.alertPercent ?? 90)],
    ['Capacity used', pct + '%', pct >= (v.alertPercent ?? 90)],
    ['Unique today', c.todayUnique ?? '–'],
    ['Can receive push', appUsers],
    ['Beacons online', `${online} / ${(v.beacons || []).length}`, online < (v.beacons || []).length]
  ].map(([l, val, hot]) => `<div class="stat${hot ? ' hot' : ''}"><div class="mute">${l}</div><div class="big">${esc(val)}</div></div>`).join('');

  const q = $('vSearch').value.trim().toLowerCase();
  const rows = S.presence.filter(p => !q || `${p.deviceId} ${p.label || ''}`.toLowerCase().includes(q));
  $('vPresence').innerHTML = rows.length ? rows.map(p => `<tr><td>${esc(p.label || p.deviceId)}</td><td>${p.appUser ? 'App user' : 'Anonymous'}</td><td>${sig(p.rssi)}</td><td>${time(p.firstSeen)}</td><td>${ago(p.lastSeen)}</td></tr>`).join('') : emptyRow(5, q ? 'No devices match.' : 'No devices inside right now.');
  $('vEvents').innerHTML = S.events.length ? S.events.map(e => `<tr><td>${time(e.ts)}</td><td>${esc(e.label || e.deviceId)}</td><td>${e.type === 'exit' ? 'Left' : 'Arrived'}</td><td>${sig(e.rssi)}</td></tr>`).join('') : emptyRow(4, 'No events yet.');
}

function renderNotify() {
  const audLabel = a => !a ? '–' : a.type === 'venue' ? 'Inside ' + venueName(a.venueId)
    : a.type === 'all' ? 'Inside any venue' : a.type === 'recent' ? `Arrived in last ${a.minutes} min${a.venueId ? ' · ' + venueName(a.venueId) : ''}`
    : `Stayed ${a.minutes}+ min${a.venueId ? ' · ' + venueName(a.venueId) : ''}`;
  $('nHist').innerHTML = S.notifs.length ? S.notifs.map(n => `<tr><td>${dateTime(n.sendAt || n.createdAt)}</td><td>${esc(n.title)}</td><td>${esc(audLabel(n.audience))}${n.ruleId ? ' (rule)' : ''}</td><td>${esc(n.recipients ?? '–')}</td><td>${esc(n.status)}</td><td>${n.status === 'scheduled' ? `<button class="ghost" data-cancel="${esc(n.id)}">Cancel</button>` : ''}</td></tr>`).join('') : emptyRow(6, 'No notifications sent yet.');

  const ruleNames = { welcome: 'Welcome on arrival', capacity: 'Capacity alert to staff', exit: 'Thank-you on exit' };
  const paramNames = { cooldownHours: 'Send at most once per device every (hours)', minDwellMinutes: 'Only if they stayed at least (minutes)', staffTopic: 'Staff notification topic' };
  $('rules').innerHTML = S.rules.length ? S.rules.map(r => `<div class="rule" data-rule="${esc(r.id)}">
      <div class="tog"><div><b>${esc(ruleNames[r.type] || r.name || r.type)}</b>${r.description ? `<div class="mute">${esc(r.description)}</div>` : ''}</div>
      <input type="checkbox" data-k="enabled" ${r.enabled ? 'checked' : ''} aria-label="Enable ${esc(ruleNames[r.type] || r.type)}"></div>
      <details><summary>Edit message</summary>
        <label>Title</label><input data-k="title" value="${esc(r.title)}" maxlength="65">
        <label>Message</label><textarea data-k="body" rows="2" maxlength="240">${esc(r.body)}</textarea>
        ${Object.entries(r.params || {}).map(([k, val]) => `<label>${esc(paramNames[k] || k)}</label><input data-p="${esc(k)}" ${typeof val === 'number' ? 'type="number"' : ''} value="${esc(val)}">`).join('')}
        <div class="btns"><button type="button" data-save-rule>Save rule</button></div>
      </details></div>`).join('') : empty('No rules returned by the backend.');
}

let pendingDelete = null;
function renderSetup() {
  $('sList').innerHTML = S.venues.length ? S.venues.map(v => `<div class="venue" data-venue="${esc(v.id)}">
    <div class="vh"><div><b>${esc(v.name)}</b><div class="mute">Capacity ${esc(v.capacity)} · alert at ${esc(v.alertPercent ?? 90)}%</div></div>
      <div class="btns" style="margin:0"><button class="ghost" data-edit>Edit</button><button class="danger" data-del>${pendingDelete === v.id ? 'Click again to delete' : 'Delete'}</button></div></div>
    <ul class="beacons">${(v.beacons || []).map(b => `<li><span><b>${esc(b.name || 'Beacon')}</b> <span class="mute">${esc(b.mac || b.uuid || b.id)}</span></span>
      <span><span class="st${b.status === 'online' ? '' : ' off'}">${b.status === 'online' ? 'Online' : 'Offline'}</span> <span class="mute">${b.lastSeen ? ago(b.lastSeen) : ''}${b.battery != null ? ' · battery ' + esc(b.battery) + '%' : ''}</span>
      <button class="ghost" data-rmb="${esc(b.id)}">Remove</button></span></li>`).join('') || '<li class="mute">No beacons assigned.</li>'}</ul>
    <form class="bform" data-addb><input name="mac" placeholder="Beacon MAC or UUID" required aria-label="Beacon MAC or UUID"><input name="name" placeholder="Label, e.g. Entrance" aria-label="Beacon label"><button>Add beacon</button></form>
  </div>`).join('') : empty(S.backendOk === false ? 'Backend not reachable.' : 'No venues yet. Add your first venue.');
}

function fillSettings() {
  const s = S.settings; if (!s) return;
  $('cRssi').value = s.rssiThreshold; $('cInt').value = s.scanIntervalSec; $('cExit').value = s.exitTimeoutSec;
  $('cAuto').checked = !!s.autoConnect; $('cAnon').checked = !!s.countAnonymous;
  showRanges();
}
function showRanges() {
  $('oRssi').textContent = $('cRssi').value + ' dBm';
  $('oInt').textContent = $('cInt').value + ' s';
  const e = +$('cExit').value; $('oExit').textContent = e >= 60 ? (e / 60).toFixed(e % 60 ? 1 : 0) + ' min' : e + ' s';
}
function renderScanners() {
  $('cScanners').innerHTML = S.scanners.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Scanner</th><th>Venue</th><th>Status</th><th>Last heartbeat</th></tr></thead><tbody>${S.scanners.map(s => `<tr><td>${esc(s.name || s.id)}${s.version ? ` <span class="mute">v${esc(s.version)}</span>` : ''}</td><td>${esc(venueName(s.venueId))}</td><td><span class="st${s.status === 'online' ? '' : ' off'}">${s.status === 'online' ? 'Online' : 'Offline'}</span></td><td>${ago(s.lastHeartbeat)}</td></tr>`).join('')}</tbody></table></div>` : empty('No scanners have reported in yet.');
}

/* ---------- live messages ---------- */
function onLive(m) {
  S.lastUpdate = Date.now();
  if (m.type === 'count') { S.counts[m.venueId] = { ...S.counts[m.venueId], ...m }; }
  else if (m.type === 'event' && m.event) {
    const e = m.event;
    S.feed.unshift(e); S.feed.length = Math.min(S.feed.length, 50);
    if (e.venueId === S.venueSel) {
      S.events.unshift(e); S.events.length = Math.min(S.events.length, 200);
      if (e.type === 'exit') S.presence = S.presence.filter(p => p.deviceId !== e.deviceId);
      else if (!S.presence.some(p => p.deviceId === e.deviceId)) S.presence.unshift({ deviceId: e.deviceId, label: e.label, appUser: e.appUser, rssi: e.rssi, firstSeen: e.ts, lastSeen: e.ts });
    }
    if (e.type === 'enter') { const h = new Date(e.ts).getHours(), x = S.hourly.find(r => r.hour === h); if (x) x.count++; }
  }
  else if (m.type === 'presence' && m.venueId === S.venueSel) { S.presence = m.devices || []; }
  else if (m.type === 'scanner' && m.scanner) { const i = S.scanners.findIndex(s => s.id === m.scanner.id); i >= 0 ? S.scanners[i] = m.scanner : S.scanners.push(m.scanner); }
  else if (m.type === 'beacon' && m.beacon) { const v = S.venues.find(x => x.id === m.venueId); if (v) { const i = (v.beacons ||= []).findIndex(b => b.id === m.beacon.id); i >= 0 ? v.beacons[i] = m.beacon : v.beacons.push(m.beacon); } }
  else if (m.type === 'notification' && m.notification) { const i = S.notifs.findIndex(n => n.id === m.notification.id); i >= 0 ? S.notifs[i] = m.notification : S.notifs.unshift(m.notification); }
  else if (m.type === 'capacity_alert') { toast(`Capacity alert: ${venueName(m.venueId)} at ${m.current} of ${m.capacity}`); }
  scheduleRender();
}
let rq = false;
function scheduleRender() { if (rq) return; rq = true; requestAnimationFrame(() => { rq = false; render(); }); }

/* ---------- routing ---------- */
const VIEWS = ['dashboard', 'venue', 'notify', 'setup', 'scanner', 'connection'];
function route() {
  const v = location.hash.slice(1);
  S.view = VIEWS.includes(v) ? v : 'dashboard';
  for (const x of VIEWS) $('v-' + x).hidden = x !== S.view;
  document.querySelectorAll('.tabs a').forEach(a => a.dataset.tab === S.view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (S.view === 'connection') fillConn();
  render(); refreshView();
}

/* ---------- notifications form ---------- */
function audience() {
  const t = $('nAud').value, a = { type: t };
  if (t !== 'all') a.venueId = $('nVenue').value || undefined;
  if (t === 'recent' || t === 'dwell') a.minutes = +$('nMin').value || 1;
  return a;
}
function syncAudFields() {
  const t = $('nAud').value;
  $('nVenueWrap').hidden = t === 'all';
  $('nMinWrap').hidden = !(t === 'recent' || t === 'dwell');
  $('nAtWrap').hidden = $('nWhen').value !== 'later';
  $('nAt').required = $('nWhen').value === 'later';
  updateReach();
}
let reachT;
function updateReach() {
  clearTimeout(reachT);
  reachT = setTimeout(async () => {
    const r = await guard(() => api.audienceSize(audience()), () => {});
    $('nReach').textContent = r ? `Audience size: ${r.count} device${r.count === 1 ? '' : 's'} with the venue app` : 'Audience size: unavailable';
  }, 300);
}
function preview() { $('pvT').textContent = $('nTitle').value || 'Title'; $('pvB').textContent = $('nBody').value || 'Message'; }

/* ---------- connection form ---------- */
function fillConn() { const c = getConn(); $('kApi').value = c.API_BASE; $('kWs').value = c.WS_URL; $('kTok').value = c.AUTH_TOKEN; $('kPoll').value = c.POLL_MS; }

/* ---------- events ---------- */
window.addEventListener('hashchange', route);

$('dVenues').addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) { S.venueSel = b.dataset.open; location.hash = 'venue'; } });
$('dHourVenue').addEventListener('change', async () => { await loadHourly(); render(); });
$('vSel').addEventListener('change', async e => { S.venueSel = e.target.value; S.presence = []; S.events = []; render(); await loadVenueDetail(); render(); });
$('vSearch').addEventListener('input', renderVenue);
$('vMore').addEventListener('click', async () => {
  const last = S.events[S.events.length - 1];
  const more = await guard(() => api.events({ venueId: S.venueSel, limit: 50, before: last?.ts }));
  if (more?.length) { S.events.push(...more); renderVenue(); } else if (more) toast('No older events.');
});

for (const id of ['nAud', 'nVenue', 'nMin', 'nWhen']) $(id).addEventListener('change', syncAudFields);
$('nTitle').addEventListener('input', preview); $('nBody').addEventListener('input', preview);
$('nForm').addEventListener('submit', async e => {
  e.preventDefault();
  const later = $('nWhen').value === 'later';
  if (later && new Date($('nAt').value) <= new Date()) { setMsg('nMsg', 'Pick a time in the future.', true); return; }
  const body = { title: $('nTitle').value.trim(), body: $('nBody').value.trim(), url: $('nLink').value.trim() || null, audience: audience(), sendAt: later ? new Date($('nAt').value).toISOString() : null };
  $('nSend').disabled = true; setMsg('nMsg', 'Sending…');
  const r = await guard(() => api.sendNotification(body), err => setMsg('nMsg', 'Not sent: ' + err.message, true));
  $('nSend').disabled = false;
  if (r) {
    setMsg('nMsg', later ? `Scheduled for ${dateTime(body.sendAt)} · ${r.recipients ?? '?'} devices` : `Sent to ${r.recipients ?? '?'} devices`);
    $('nForm').reset(); preview(); syncAudFields(); await loadNotify(); renderNotify();
  }
});
$('nHist').addEventListener('click', async e => {
  const b = e.target.closest('[data-cancel]'); if (!b) return;
  b.disabled = true;
  if (await guard(() => api.cancelNotification(b.dataset.cancel).then(() => true))) { toast('Scheduled notification cancelled.'); await loadNotify(); renderNotify(); }
  else b.disabled = false;
});
$('nRefresh').addEventListener('click', async () => { await loadNotify(); renderNotify(); });
$('rules').addEventListener('change', async e => {
  if (e.target.dataset.k !== 'enabled') return;
  const el = e.target.closest('[data-rule]'), r = S.rules.find(x => x.id === el.dataset.rule);
  const ok = await guard(() => api.saveRule(r.id, { ...r, enabled: e.target.checked }));
  if (ok) { Object.assign(r, ok); toast(`${e.target.checked ? 'Enabled' : 'Disabled'} rule.`); } else e.target.checked = !e.target.checked;
});
$('rules').addEventListener('click', async e => {
  if (!e.target.matches('[data-save-rule]')) return;
  const el = e.target.closest('[data-rule]'), r = S.rules.find(x => x.id === el.dataset.rule);
  const upd = { ...r, title: el.querySelector('[data-k=title]').value, body: el.querySelector('[data-k=body]').value, params: { ...r.params } };
  el.querySelectorAll('[data-p]').forEach(i => upd.params[i.dataset.p] = i.type === 'number' ? +i.value : i.value);
  const ok = await guard(() => api.saveRule(r.id, upd));
  if (ok) { Object.assign(r, ok); toast('Rule saved.'); }
});

$('sForm').addEventListener('submit', async e => {
  e.preventDefault();
  const id = $('sId').value, v = { name: $('sName').value.trim(), capacity: +$('sCap').value, alertPercent: +$('sWarn').value };
  const r = await guard(() => id ? api.updateVenue(id, v) : api.createVenue(v), err => setMsg('sMsg', err.message, true));
  if (r) { setMsg('sMsg', id ? 'Venue updated.' : 'Venue added.'); resetVenueForm(); await loadVenues(); renderSetup(); }
});
function resetVenueForm() { $('sForm').reset(); $('sId').value = ''; $('sWarn').value = 90; $('sFormTitle').textContent = 'Add a venue'; $('sCancel').hidden = true; }
$('sCancel').addEventListener('click', () => { resetVenueForm(); setMsg('sMsg', ''); });
$('sList').addEventListener('click', async e => {
  const vEl = e.target.closest('[data-venue]'); if (!vEl) return;
  const v = S.venues.find(x => x.id === vEl.dataset.venue);
  if (e.target.matches('[data-edit]')) {
    $('sId').value = v.id; $('sName').value = v.name; $('sCap').value = v.capacity; $('sWarn').value = v.alertPercent ?? 90;
    $('sFormTitle').textContent = 'Edit ' + v.name; $('sCancel').hidden = false; $('sName').focus();
  }
  if (e.target.matches('[data-del]')) {
    if (pendingDelete !== v.id) { pendingDelete = v.id; renderSetup(); setTimeout(() => { if (pendingDelete === v.id) { pendingDelete = null; renderSetup(); } }, 4000); return; }
    pendingDelete = null;
    if (await guard(() => api.deleteVenue(v.id).then(() => true))) { toast('Venue deleted.'); await loadVenues(); }
    renderSetup();
  }
  if (e.target.matches('[data-rmb]')) {
    if (await guard(() => api.removeBeacon(v.id, e.target.dataset.rmb).then(() => true))) { toast('Beacon removed.'); await loadVenues(); renderSetup(); }
  }
});
$('sList').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, v = f.closest('[data-venue]').dataset.venue;
  const r = await guard(() => api.addBeacon(v, { mac: f.mac.value.trim(), name: f.name.value.trim() || null }));
  if (r) { toast('Beacon added.'); await loadVenues(); renderSetup(); }
});

for (const id of ['cRssi', 'cInt', 'cExit']) $(id).addEventListener('input', showRanges);
$('cForm').addEventListener('submit', async e => {
  e.preventDefault();
  const s = { rssiThreshold: +$('cRssi').value, scanIntervalSec: +$('cInt').value, exitTimeoutSec: +$('cExit').value, autoConnect: $('cAuto').checked, countAnonymous: $('cAnon').checked };
  const r = await guard(() => api.saveSettings(s), err => setMsg('cMsg', err.message, true));
  if (r) { S.settings = r; setMsg('cMsg', 'Saved. Scanners pick this up on their next check-in.'); }
});
$('cRefresh').addEventListener('click', async () => { await loadScanner(); renderScanners(); });

$('kForm').addEventListener('submit', async e => {
  e.preventDefault();
  saveConn({ API_BASE: $('kApi').value.trim(), WS_URL: $('kWs').value.trim(), AUTH_TOKEN: $('kTok').value, POLL_MS: Math.max(1000, +$('kPoll').value || 5000) });
  setMsg('kMsg', 'Saved. Reconnecting…');
  live.restart(); restartPolling(); await loadVenues(); await refreshView();
  setMsg('kMsg', S.backendOk ? 'Connected.' : 'Saved, but the backend did not answer.', !S.backendOk);
});
$('kTest').addEventListener('click', async () => {
  const prev = getConn();
  saveConn({ ...prev, API_BASE: $('kApi').value.trim(), AUTH_TOKEN: $('kTok').value });
  try { const h = await api.health(); setMsg('kMsg', 'Backend answered' + (h?.version ? ' · version ' + h.version : '') + '.'); }
  catch (err) { setMsg('kMsg', err.message, true); }
  saveConn(prev);
});

/* ---------- polling fallback ---------- */
let pollT;
function restartPolling() {
  clearInterval(pollT);
  pollT = setInterval(() => { if (S.liveState !== 'live' && !document.hidden) refreshView(); }, getConn().POLL_MS);
}

/* ---------- clock on phone preview ---------- */
const clock = () => $('nClock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, '');
clock(); setInterval(clock, 30000);

/* ---------- start ---------- */
const live = connectLive({
  onMessage: onLive,
  onStatus: s => { const wasLive = S.liveState === 'live'; S.liveState = s; renderConn(); if (s === 'live' && !wasLive) refreshView(); }
});
restartPolling();
preview(); syncAudFields();
loadVenues().then(route);
