# Venue beacon console (front end)

Plain HTML, CSS and JavaScript modules. No build step, no framework.

## Run it

ES modules must be served over HTTP (opening index.html from disk will not work):

```
cd venue-frontend
python -m http.server 5500
```
Then open http://localhost:5500.

## Point it at the backend

Default URLs are in `js/config.js` (`http://localhost:8000/api` and `ws://localhost:8000/ws`).
You can also change them in the app's Connection tab; that is saved in the browser.

Until the backend is running the console shows "Backend unreachable" and empty states.
There is no sample or simulated data.

## Files

- `index.html` — layout of all six tabs
- `css/styles.css` — styling (light and dark follow the system setting)
- `js/config.js` — connection defaults
- `js/api.js` — every REST call the UI makes
- `js/live.js` — WebSocket with auto-reconnect
- `js/app.js` — state, rendering, forms
- `API.md` — the contract the backend must implement

## Tabs

- Dashboard: total inside, per-venue counts vs capacity, footfall by hour, latest arrivals/exits
- Venue detail: devices inside now with signal strength, event log
- Notifications: compose and schedule pushes by audience, phone preview, automatic rules, history
- Venues & beacons: add/edit/delete venues, assign beacons, beacon online status and battery
- Scanner: signal threshold, scan interval, exit timeout, auto-connect, anonymous counting; scanner health
- Connection: backend URLs, token, polling interval, connection test
