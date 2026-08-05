# Deployment notes

Target: one VPS, friends-only, five concurrent matches.

## The `botrunner` user

Everything match-related runs as a dedicated unprivileged Linux user called
**`botrunner`** — the game server and both bots.

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin botrunner
```

Bots are programs written by other people. Even when everyone is a friend, a
typo in a bot is a program running on your machine. Running as `botrunner` means
the worst an accident can do is damage `botrunner`'s own files, not the web app,
the database credentials, or the rest of the box.

The web backend keeps running as its own user and never executes bot code; it
only spawns match processes as `botrunner`.

## Measured resource use

Five concurrent matches, template bots, measured on an 8-core machine:

| | |
|---|---|
| Processes | 15 (5 game servers + 10 bots) |
| CPU | ~7% of one core, total |
| Memory | ~600 MB resident, total |

A match is almost entirely idle: the server ticks 10 times a second and does
very little each tick. **Five concurrent matches is not a demanding workload** —
a 2 core / 4 GB VPS has plenty of room, and the limit could be raised well
beyond five if the queue ever backs up.

The real ceiling is spectator bandwidth, not match compute: each viewer receives
roughly 30-50 KB/s. Enable `permessage-deflate` on the spectator WebSocket
before worrying about anything else; the packets compress very well.

## Timeouts

`Server/Config/Setting.js` sets both `CONNECTION_TIMEOUT` and
`PICK_TANK_TIMEOUT` to 5 seconds. A bot that does not connect, or does not place
its tanks in time, forfeits. This is what stops a hung bot from holding one of
the five match slots open forever.

The match runner must **also** hard-kill the whole process group at ~180 seconds
regardless, because a bot can connect, place its tanks, and only then hang. The
game server has no wall-clock guard of its own beyond the 150 second match
limit.

## Serving replays

Replay files are UTF-8 text, and the Observer reads them with `XMLHttpRequest`
as a **string**, not as bytes. Serve them with:

```
Content-Type: text/plain; charset=utf-8
```

Any other content type or charset makes the browser decode them wrongly and the
replay silently breaks. The same reasoning applies to the live spectator
WebSocket: it must carry **text** frames, never binary.

See `docs/PROTOCOL.md` for why.

## Ports

The game server listens on `127.0.0.1` only, one port per running match (for
example 3100-3199 from a pool). **Never expose these ports publicly.** Browsers
talk to the web backend, which relays the packet stream; they never connect to a
game server directly.
