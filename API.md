# Venue beacon console — backend API contract

The front end talks to the backend over REST (JSON) and an optional WebSocket.
All times are ISO 8601 strings in UTC (e.g. `2026-12-17T05:10:00Z`).
If an access token is set in the Connection tab, REST calls send
`Authorization: Bearer <token>` and the WebSocket URL gets `?token=<token>`.

The backend must allow CORS from wherever the front end is served
(e.g. `Access-Control-Allow-Origin: http://localhost:5500`, methods GET/POST/PUT/DELETE,
headers `Content-Type, Authorization`).

Errors: any non-2xx status. Optional JSON body `{ "detail": "message" }` is shown to the user.

---

## Health

`GET /api/health` → `{ "status": "ok", "version": "1.0.0" }`

## Venues and beacons

`GET /api/venues`
```json
[{
  "id": "hall",
  "name": "Main hall",
  "capacity": 120,
  "alertPercent": 90,
  "beacons": [
    { "id": "b1", "mac": "AA:BB:CC:DD:EE:01", "name": "Entrance",
      "status": "online", "lastSeen": "2026-12-17T05:10:00Z", "battery": 87 }
  ]
}]
```
`status` is `"online"` or `"offline"`. `battery` is optional (0–100).

`POST /api/venues` body `{ "name", "capacity", "alertPercent" }` → created venue
`PUT /api/venues/{id}` same body → updated venue
`DELETE /api/venues/{id}` → 204
`POST /api/venues/{id}/beacons` body `{ "mac": "AA:BB:..." or UUID, "name": "Entrance" | null }` → created beacon
`DELETE /api/venues/{id}/beacons/{beaconId}` → 204

## Counts, presence, events

`GET /api/counts`
```json
[{ "venueId": "hall", "current": 42, "todayUnique": 310, "lastUpdated": "2026-12-17T05:10:00Z" }]
```
`current` = devices currently inside (signal ≥ threshold, seen within exit timeout,
and respecting `countAnonymous`).

`GET /api/venues/{id}/presence`
```json
[{ "deviceId": "dev_8f2a", "label": "Pixel 8", "appUser": true,
   "rssi": -64, "firstSeen": "...", "lastSeen": "..." }]
```
`label` is optional. `appUser` = the device is linked to a venue-app account and can receive push.
Do not expose raw MAC addresses of anonymous phones; use a hashed or rotating id.

`GET /api/events?venueId=hall&limit=50&before=<ISO time>` (all params optional; newest first)
```json
[{ "id": "e1", "ts": "...", "venueId": "hall", "deviceId": "dev_8f2a",
   "label": "Pixel 8", "appUser": true, "type": "enter", "rssi": -64 }]
```
`type` is `"enter"` or `"exit"`. `before` is used for "Load older events".

`GET /api/stats/hourly?venueId=hall&date=2026-12-17` (`venueId` omitted = all venues; `date` is the viewer's local date)
```json
[{ "hour": 8, "count": 12 }, { "hour": 9, "count": 30 }]
```
`count` = arrivals in that hour.

## Scanner

`GET /api/scanners`
```json
[{ "id": "pi-01", "name": "Hall scanner", "venueId": "hall",
   "status": "online", "lastHeartbeat": "...", "version": "0.3.1" }]
```

`GET /api/settings` / `PUT /api/settings` (PUT returns the saved object)
```json
{ "rssiThreshold": -80, "scanIntervalSec": 2, "exitTimeoutSec": 60,
  "autoConnect": true, "countAnonymous": true }
```
UI ranges: rssiThreshold −100…−40, scanIntervalSec 1…30, exitTimeoutSec 10…600.

## Notifications

Audience object used everywhere:
```json
{ "type": "venue" | "all" | "recent" | "dwell", "venueId": "hall", "minutes": 15 }
```
- `venue`: app users inside `venueId`
- `all`: app users inside any venue
- `recent`: arrived within `minutes` (optionally limited to `venueId`)
- `dwell`: inside for at least `minutes` (optionally limited to `venueId`)

`POST /api/notifications/audience-size` body = audience → `{ "count": 17 }`

`POST /api/notifications`
```json
{ "title": "Happy hour", "body": "2-for-1 until 7pm", "url": "https://..." | null,
  "audience": { ... }, "sendAt": null | "2026-12-17T13:30:00Z" }
```
→ `{ "id": "n1", "recipients": 17, "status": "sent" | "scheduled" }`
The backend delivers through FCM (Android) / APNs (iOS) using the app users' push tokens.

`GET /api/notifications?limit=50` (newest first)
```json
[{ "id": "n1", "title": "...", "body": "...", "audience": { ... },
   "recipients": 17, "status": "sent" | "scheduled" | "failed" | "cancelled",
   "createdAt": "...", "sendAt": null, "ruleId": null }]
```
`ruleId` is set when an automatic rule sent it.

`DELETE /api/notifications/{id}` → 204 (cancels a scheduled one)

## Automatic rules

`GET /api/rules`
```json
[
 { "id": "welcome", "type": "welcome", "enabled": true,
   "title": "Welcome to {venue}", "body": "Open the app for today's events.",
   "params": { "cooldownHours": 24 } },
 { "id": "capacity", "type": "capacity", "enabled": true,
   "title": "Capacity alert: {venue}", "body": "{current} of {capacity} inside.",
   "params": { "staffTopic": "staff" } },
 { "id": "exit", "type": "exit", "enabled": false,
   "title": "Thanks for visiting", "body": "Tell us how it went.",
   "params": { "minDwellMinutes": 10 } }
]
```
`PUT /api/rules/{id}` body = full rule → saved rule. Optional `description` string is shown under the name.
Placeholders such as `{venue}` are filled in by the backend.

---

## WebSocket `/ws`

Server → client JSON messages. All are optional; the UI also polls REST when the socket is down.

```json
{ "type": "count", "venueId": "hall", "current": 43, "todayUnique": 311, "lastUpdated": "..." }
{ "type": "event", "event": { ...same shape as /events item... } }
{ "type": "presence", "venueId": "hall", "devices": [ ...same shape as /presence... ] }
{ "type": "scanner", "scanner": { ...same shape as /scanners item... } }
{ "type": "beacon", "venueId": "hall", "beacon": { ...beacon object... } }
{ "type": "notification", "notification": { ...same shape as /notifications item... } }
{ "type": "capacity_alert", "venueId": "hall", "current": 110, "capacity": 120 }
```
