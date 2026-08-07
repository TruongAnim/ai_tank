# Backend API

```bash
cd web/backend
npm start
```

Serves the API, the Observer, the replay files and the spectator relay from one
process. Matches run as child processes, so a misbehaving bot cannot reach it.

| | |
|---|---|
| API | `http://host:8080/api` |
| Relay | `ws://host:8081/watch/<matchId>` |
| Replays | `http://host:8080/replays/<matchId>.glr` |
| Observer | `http://host:8080/Observer/watch.html?match=<matchId>&relay=8081` |

## Authentication

Reads are open — browsing the board and watching matches needs no account.
Anything that changes something needs a Firebase ID token:

```
Authorization: Bearer <firebase id token>
```

With no Firebase project configured, every request is attributed to a single
local developer instead, so the arena can be worked on offline.

## Endpoints

### `GET /api/health`
```json
{"ok": true, "store": "firestore", "queue": {"running": 1, "queued": 0, "slots": 5}}
```

### `GET /api/me`
The caller, or `{"user": null}` when anonymous. Also refreshes the user record.

### `GET /api/bots?uid=&limit=`
Every bot, or one user's. Bots are public: names and records are visible to
everyone, source code is not exposed by any endpoint.

### `POST /api/bots`  *(auth)*
```json
{"name": "Sniper", "language": "py", "source": "#!/usr/bin/env python3\n..."}
```
A bot is a single file sent as text — no multipart, no archive. `language` is
`py` or `js`, and the file is capped at 256 KB.

The saved filename is derived from the generated bot id, never from anything
the uploader typed, so an upload cannot escape the bot directory.

An uploaded bot sits alone in the upload directory, with no `PyWS` or `NodeWS`
next to it. The judge sets `AI_TANK_SDK` to the repository root when it spawns a
bot, and both templates look there first — so an unmodified template works
whether it is run from the SDK, from `Arena/`, or from an upload directory.
A bot that replaces the template's import block has to handle that itself.

### `DELETE /api/bots/:id`  *(auth, owner only)*
Removes the record. The file stays on disk because finished matches still
reference it, and a replay is worthless once the bots behind it are gone.

### `GET /api/matches?status=&uid=&limit=`
Newest first. `status` is `queued`, `running`, `finished` or `failed`.

The browser can also listen to the `matches` collection in Firestore directly,
which is how the board updates itself without polling.

### `GET /api/matches/:id`
```json
{"match": {...}, "live": true}
```
`live` means the relay still has the packet stream in memory, so the match can
be watched live rather than from its replay file.

### `POST /api/matches`  *(auth)*
```json
{"bot1Id": "...", "bot2Id": "..."}
```
The first bot must be one of yours; anyone's bot may be challenged. `bot1` plays
TEAM_1 (left), `bot2` plays TEAM_2 (right). Queued immediately, and started as
soon as a slot frees up.

### `GET /api/stats?uid=`
Site-wide, or for one user: bot counts by language, match counts by status,
results and average duration.

## Match lifecycle

```
queued ──> running ──> finished
                  └──> failed
```

- **queued** — waiting for one of the five slots.
- **running** — a game server and two bots are alive; `live` is true and the
  relay is recording.
- **finished** — `result`, `durationSeconds` and `replayPath` are set, and both
  bots' win/loss counters have been updated.
- **failed** — `errorMessage` explains it in terms a player can act on: a hung
  bot, a missing file, a bot that crashed the game.

A backend restart fails any match left marked running, since nothing is going to
finish it, and re-queues anything that had not started.

## Concurrency

Five matches at once by default (`MAX_CONCURRENT_MATCHES`). Measured: five
concurrent matches cost about 7% of one CPU core and 600 MB, so this is a policy
choice rather than a hardware limit. Each match gets its own loopback port from
a pool starting at `GAME_PORT_START`.

Those game server ports are bound to `127.0.0.1` and must never be exposed.
Browsers talk to the relay, never to a game server.
