# Deploying the arena

One VPS, one process, five concurrent matches. Everything below assumes Ubuntu
22.04 or newer; adapt the package manager for anything else.

> Looking for the short path? [DOCKER.md](DOCKER.md) does all of this in one
> container on a machine you already own, and puts it online through a
> Cloudflare Tunnel instead of nginx and certbot. This page is the manual
> version, and the reference for what the container is actually doing.

---

## What you need first

| | |
|---|---|
| **A VPS** | 2 vCPU / 4 GB is comfortable. See the measurements below. |
| **A domain** | Needed for HTTPS, and Firebase will not allow Google sign-in from a bare IP. |
| **A Firebase project** | Already set up — see [FIREBASE_SETUP.md](FIREBASE_SETUP.md). |
| **The service account file** | On your own machine. It must reach the server **without** going through git. |

### How much machine

Measured on this project, five concurrent matches (five game servers and ten
bots, fifteen processes):

| | |
|---|---|
| CPU | ~7% of one core, total |
| Memory | ~600 MB, total |

A match is almost entirely idle: the server ticks ten times a second and does
very little each tick. **Five concurrent matches is not a demanding workload.**

Spectators cost about **4 KB/s each**, measured by dividing real replay files by
their duration — a 122 second match produces 460 KB. A viewer who joins a match
already in progress first receives everything so far in one burst, so budget the
whole replay size for that moment, but the steady rate afterwards is small.
Fifty people watching at once is under 200 KB/s.

---

## 1. Base packages

```bash
sudo apt update
sudo apt install -y nginx git python3 curl
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v && python3 -V
```

## 2. The `botrunner` user

Everything match-related runs as a dedicated unprivileged user — the game server
and both bots.

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin botrunner
```

Bots are programs written by other people. Even when everyone is a friend, a
typo in a bot is a program running on your machine. Running as `botrunner` means
the worst an accident can do is damage `botrunner`'s own files, not your
database credentials or the rest of the box.

## 3. The code

```bash
sudo mkdir -p /opt/ai-tank
sudo chown botrunner:botrunner /opt/ai-tank
sudo -u botrunner git clone https://github.com/TruongAnim/ai_tank.git /opt/ai-tank
cd /opt/ai-tank

sudo -u botrunner npm --prefix web/backend  install --omit=dev
sudo -u botrunner npm --prefix web/frontend install
sudo -u botrunner npm --prefix web/frontend run build
```

The last command writes `web/frontend/dist`, which the backend serves. **Rebuild
it every time you deploy frontend changes** — the backend serves whatever is on
disk, so forgetting leaves the old site running with no error anywhere.

## 4. The service account

This file is a private key with full admin access to your Firebase project. It
is git-ignored, so it has to be copied across by hand. From **your own machine**:

```bash
scp web/backend/secrets/serviceAccount.json you@your-server:/tmp/sa.json
```

Then on the server:

```bash
sudo -u botrunner mkdir -p /opt/ai-tank/web/backend/secrets
sudo mv /tmp/sa.json /opt/ai-tank/web/backend/secrets/serviceAccount.json
sudo chown botrunner:botrunner /opt/ai-tank/web/backend/secrets/serviceAccount.json
sudo chmod 600 /opt/ai-tank/web/backend/secrets/serviceAccount.json
```

Never commit it, never paste it into a chat, never put it in the frontend. If it
leaks, revoke it in the Firebase console and generate a new one.

## 5. Configuration

```bash
sudo -u botrunner cp /opt/ai-tank/web/backend/.env.example /opt/ai-tank/web/backend/.env
sudo -u botrunner nano /opt/ai-tank/web/backend/.env
```

```ini
FIREBASE_SERVICE_ACCOUNT=secrets/serviceAccount.json

PORT=8080
RELAY_PORT=8081

# Empty on purpose. It tells the browser the relay is on this same origin,
# because nginx proxies it there under TLS. Leaving it at 8081 would make the
# page try wss://your-domain:8081, where nothing is terminating TLS - and live
# match watching would silently fail while everything else worked.
RELAY_PUBLIC_PORT=

MAX_CONCURRENT_MATCHES=5
GAME_PORT_START=3100

BOT_DIR=../../data/bots
REPLAY_DIR=../../data/replays
```

Check it before going further:

```bash
cd /opt/ai-tank/web/backend && sudo -u botrunner npm run check
```

You want your project id, and both `firestore` and `auth` reported as reachable.
Being configured is not the same as working — this actually calls both services.

## 6. Run it as a service

```bash
sudo cp /opt/ai-tank/deploy/ai-tank.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now ai-tank
sudo systemctl status ai-tank
```

```bash
curl -s http://127.0.0.1:8080/api/health
```

## 7. nginx

```bash
sudo cp /opt/ai-tank/deploy/nginx.conf /etc/nginx/sites-available/ai-tank
sudo nano /etc/nginx/sites-available/ai-tank      # set your domain
sudo ln -s /etc/nginx/sites-available/ai-tank /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

The `/watch/` block matters more than it looks: it carries the live match
packets and needs the `Upgrade` and `Connection` headers, or the WebSocket
handshake fails and nobody can watch a match live. Replays would still work,
which makes it a confusing failure to diagnose.

## 8. HTTPS

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d arena.example.com
```

Certbot rewrites the nginx file to add the certificate and a redirect from port
80. Renewal is automatic.

## 9. Close the other ports

Only 80 and 443 should be reachable from outside. The game servers listen on
`127.0.0.1` only, but the backend and relay do not have to be exposed either.

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status
```

## 10. Tell Firebase about the domain

In the Firebase console: **Authentication → Settings → Authorized domains → Add
domain**, and enter `arena.example.com`.

Without this, Google sign-in fails with `auth/unauthorized-domain`. The site
shows that message under the sign-in button.

---

## Check it works

Open `https://arena.example.com` and confirm, in this order:

1. **The match board loads** and says "Updating live" — Firestore rules are
   published and the browser can read them.
2. **Google sign-in works** — the domain is authorised.
3. **The Guide page downloads** all four templates.
4. **Upload two bots and start a match.** Watch it live. This is the one that
   exercises everything: the queue, the judge, the relay through nginx, and the
   replay afterwards.

If the match runs but the live view stays blank while the replay works
afterwards, the `/watch/` proxy is wrong — check step 7 and that
`RELAY_PUBLIC_PORT` is empty.

---

## Updating

```bash
cd /opt/ai-tank
sudo -u botrunner git pull
sudo -u botrunner npm --prefix web/backend  install --omit=dev
sudo -u botrunner npm --prefix web/frontend install
sudo -u botrunner npm --prefix web/frontend run build
sudo systemctl restart ai-tank
```

Restarting kills every running match. The backend handles this: it stops the
match processes on `SIGTERM`, marks anything that was running as failed, and
re-queues anything that had not started. Nobody is left staring at a match that
will never end.

## Watching it

```bash
sudo journalctl -u ai-tank -f
```

Match activity appears as `[queue] start …` and `[queue] done … -> TEAM_1_WIN
after 87.4s`.

## Backups

Firestore holds the accounts, bots and match records; Google keeps that. What
lives only on this machine is `/opt/ai-tank/data` — the uploaded bot files and
the replays.

```bash
sudo tar czf ~/ai-tank-data-$(date +%F).tar.gz -C /opt/ai-tank data
```

Losing it costs the replays and the bot source; the records in Firestore would
point at files that are gone.

---

## Things that will bite

**Rebuild the frontend after every deploy.** The backend serves
`web/frontend/dist` from disk. Forget, and the site keeps running the old
version with nothing in any log to say so.

**Replays are UTF-8 text, not binary.** The backend already sets
`Content-Type: text/plain; charset=utf-8` on them, and the relay sends text
frames. If you ever put a CDN or another proxy in front, do not let it convert
or re-encode them — the Observer reads a replay as a string, and a re-encoded
one decodes to garbage.

**Disk fills with replays.** Each is 200–500 KB. At a few hundred matches a day
that is a slow leak rather than a fast one, but there is no retention policy
yet. Watch `du -sh /opt/ai-tank/data/replays` and delete old ones when needed.

**Bots are not sandboxed.** `botrunner` and the systemd hardening stop accidents,
not attacks. Anyone who can upload a bot can run code on the machine as
`botrunner`. That is a deliberate choice for a friends-only arena — if you ever
open it up, containers per match come first.
