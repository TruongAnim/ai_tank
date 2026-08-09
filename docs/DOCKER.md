# Running the arena in Docker

One image, one container. Node, Python and the whole game come with it, so the
machine needs nothing installed but Docker itself.

This is the alternative to [DEPLOYMENT.md](DEPLOYMENT.md), which sets the same
thing up by hand on a VPS. Use this one to run the arena on a machine you
already own — a Mac Mini in the corner, a spare Windows box — and reach it from
outside with a Cloudflare Tunnel.

---

## What you need

| | |
|---|---|
| **Docker Desktop** | macOS, Windows or Linux. It brings `docker compose` with it. |
| **Nothing else** | No Node, no Python, no nginx, no certificate. |

A Firebase project and a domain are only needed once you want real accounts and
people outside the house. Everything below works without either.

### How much machine

Measured on the running container, five concurrent matches — fifteen processes,
five game servers and ten bots:

| | |
|---|---|
| CPU | ~17% of one core |
| Memory | ~235 MB |
| Image | 580 MB on disk |

A match is mostly idle: ten ticks a second, very little per tick. Any machine
that can run Docker Desktop can run five matches without noticing.

### Install Docker Desktop

```bash
brew install --cask docker-desktop
```

Windows: download it from docker.com and pick the WSL2 backend when asked. The
container is Linux either way, so the host OS barely matters.

Then launch it once and let it finish setting itself up — it asks for an
administrator password to install its privileged helper.

---

## 1. Start it

```bash
docker compose up -d --build
```

The first build takes a few minutes: it installs both dependency sets and
builds the Vue app inside the image. Later builds reuse those layers unless a
`package.json` changed.

Then open **http://localhost:8080**.

You are in **dev mode**: an in-memory store, no Firebase, and a "Local
Developer" sign-in on the header. Upload two bots from the Guide page, start a
match, watch it. That exercises the queue, the judge, the relay and the replay —
if that works, the image is right.

```bash
docker compose logs -f
```

Match activity shows up as `[queue] start …` and
`[queue] done … -> TEAM_1_WIN after 87.4s`.

## 2. Turn on Firebase

Dev mode forgets everything when the container stops. For real accounts and
records that survive, point the arena at your Firebase project — see
[FIREBASE_SETUP.md](FIREBASE_SETUP.md) for how to create the service account.

```bash
cp .env.example .env
```

```ini
FIREBASE_SERVICE_ACCOUNT=secrets/serviceAccount.json
```

Put the file itself at `web/backend/secrets/serviceAccount.json`. Compose mounts
that directory into the container read-only. It is deliberately **not** in the
image: a private key baked into a layer stays in that layer forever, even if a
later one deletes it.

```bash
docker compose up -d
docker compose exec arena node src/check-config.js
```

You want your project id, and both `firestore` and `auth` reported reachable.
Being configured is not the same as working — that command actually calls both.

## 3. Publish it with a Cloudflare Tunnel

The tunnel dials **out** to Cloudflare. Nothing has to be forwarded on your
router, no port has to be open, and the certificate is Cloudflare's problem.

**You need a domain on Cloudflare nameservers.** Bought anywhere, but its DNS
has to be delegated to Cloudflare for a named tunnel to work.

1. Cloudflare dashboard → **Zero Trust → Networks → Tunnels → Create a tunnel**
   → *Cloudflared*. Name it, and copy the token out of the install command it
   shows you. Put it in `.env` as `TUNNEL_TOKEN=`.

2. Still in the tunnel, add **two** public hostnames, in this order:

   | Order | Subdomain | Path | Service |
   |---|---|---|---|
   | 1 | `arena` | `/watch/*` | `HTTP` → `arena:8081` |
   | 2 | `arena` | *(empty)* | `HTTP` → `arena:8080` |

   The first one is the live match relay and it **has to come first** — rules
   match in order, and the catch-all would otherwise swallow it. Get this wrong
   and replays still work while live watching silently does not, which is a
   miserable thing to diagnose.

   `HTTP` is correct for the WebSocket too. cloudflared handles the upgrade.

3. Firebase console → **Authentication → Settings → Authorized domains → Add
   domain** → `arena.example.com`. Without it Google sign-in fails with
   `auth/unauthorized-domain`.

4. Start with the tunnel:

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.tunnel.yml up -d
   ```

   That overlay also stops publishing 8080 and 8081 on the host — cloudflared
   reaches the container over the compose network — and switches the page to
   expecting the relay on its own origin.

If you would rather keep the routing in this repo than in the dashboard, see
[../docker/cloudflared/config.example.yml](../docker/cloudflared/config.example.yml).

---

## Day to day

```bash
docker compose up -d --build     # deploy a change
docker compose logs -f           # watch it
docker compose restart arena     # restart
docker compose down              # stop
docker compose ps                # is it healthy?
```

**Rebuilding is how you deploy.** The Vue app is built into the image, so
`docker compose up -d` on its own runs the old one. `--build` is not optional
after a frontend change.

Restarting kills every running match, and the backend handles it: matches that
were running are marked failed, matches that had not started are re-queued.

### Where the data is

`./data` on the host, mounted at `/app/data`:

```
data/bots      uploaded bot source
data/replays   one .glr per finished match, 200-500 KB each
```

It survives rebuilds because it is a mount, not part of the image. Firestore
holds the accounts and match records; this is the part that only exists here.

```bash
tar czf ai-tank-data-$(date +%F).tar.gz data
```

There is no retention policy yet. At a few hundred matches a day the replays are
a slow leak — check `du -sh data/replays` occasionally.

### Keeping it up

`restart: unless-stopped` brings the container back after a crash or a reboot,
as long as Docker Desktop starts with the machine — turn that on in its
settings. On Windows, also set active hours, or Windows Update will reboot the
machine at 3am and take the site with it.

---

## Things that will bite

**A frontend change needs `--build`.** Nothing in any log says the site is
stale.

**The relay needs its own route.** Both nginx and the tunnel have to send
`/watch/` to port 8081, and `RELAY_PUBLIC_PORT` has to agree: `8081` when the
browser reaches the container directly, empty when a proxy puts the relay on
the site's own origin. The two compose files set it correctly for their own
case; the failure looks like "replays work, live does not".

**Bots are not sandboxed from each other.** The container is one boundary and
`botrunner` inside it is another, but everyone's bots share both. That is a
deliberate choice for a friends-only arena. Opening it up means one container
per match.

**Docker Desktop has to be running.** Obvious, but it is the difference between
a server and an app on your desktop — quitting Docker Desktop takes the site
down, and it does not start until you log in unless you have told it to.

### The container will not start

```bash
docker compose logs arena
```

`NOT READY - no file at …/serviceAccount.json` means
`FIREBASE_SERVICE_ACCOUNT` is set but the file is not where the mount expects
it. Empty the variable to fall back to dev mode.

### Port 8080 already in use

Something else on the machine has it. Change the left half only:

```yaml
ports:
  - "9080:8080"
```

The right half is the port inside the container and the backend is configured
for it.

### A match ends instantly with a forfeit

The bot could not start. A forfeit is a legitimate result, so nothing looks
broken — the giveaway is the duration, a second or two instead of tens of them.

See what is actually running:

```bash
docker compose exec arena ps -eo pid,args
```

During a match that is one `Server/Server.js` and two bots per slot. Then run
the bot by hand to see its error:

```bash
docker compose exec arena python3 /app/data/bots/<id>.py
```

A Python bot that cannot import `PyWS` means `AI_TANK_SDK` did not reach it —
which should not happen in the image, since the judge sets it to `/app`.
