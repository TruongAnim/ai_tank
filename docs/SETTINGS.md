# Changing the arena's limits

Two limits can be changed from the Firebase console while the arena is running.
Nothing restarts, nothing redeploys.

| Setting | Default | What it does |
|---|---|---|
| `maxBotsPerUser` | 5 | How many bots one person may keep at once |
| `maxConcurrentMatches` | 5 | How many matches may be in flight before new challenges are turned away |

---

## Where it lives

**Firebase console → Firestore Database → `settings` → `arena`**

```
settings/arena
├── maxBotsPerUser        number   5
└── maxConcurrentMatches  number   5
```

Edit a value and save. The backend re-reads the document at most **30 seconds**
later, so give it half a minute before deciding nothing happened.

If the document does not exist, the defaults apply — the arena runs fine
without it. Create it with those two fields when you want to change something.

### Why a document and not Firebase Remote Config

Remote Config is built for client apps. Reading it from a server means a
separate template API to keep working, and it would still need a fallback for
running without Firebase at all. This is one read of a database the arena
already talks to, it is visible in a console you already have open, and it
degrades to the environment defaults on its own.

---

## What happens when someone hits a limit

**Bots.** The profile page says *"You are using 4 of your 5 bot slots"* before
anyone writes anything, and greys out Upload at the limit. Someone who posts
straight at the API gets `409` and a message naming the number.

**Matches.** Pressing Fight when the arena is full gives
*"The arena is busy — 5 matches already going, and 5 is the limit. Try again
in a minute."* The challenge is **not** queued; they have to press it again.

That is on purpose. A queue that accepts everything and works through it later
means someone presses Fight, sees nothing happen, and presses it four more
times.

---

## Two things worth knowing

**The match check is deliberately not atomic.** Two people pressing Fight in
the same instant can both pass it and make one match too many. Preventing that
needs a lock or a transaction, and the cost of being wrong is a few percent of
a CPU core for two minutes.

**`maxConcurrentMatches` should stay at or below `MAX_CONCURRENT_MATCHES`** in
the environment (`.env`, default 5). The environment value is the hard
capacity: it sizes the port pool and the number of matches the judge will run
at once. Setting the document higher does not break anything — the extra
matches queue and start as slots free — but people will be told the arena is
free when it is not, and then wait.

To raise the real capacity, change `MAX_CONCURRENT_MATCHES` in `.env` and
restart. Five matches were measured at about 17% of one core and 235 MB, so
there is room.

---

## Checking what is in effect

```bash
curl -s https://arena.earth.io.vn/api/health
```

```json
{"ok":true,"store":"firestore","queue":{"running":0,"queued":0,"slots":5},
 "limits":{"maxBotsPerUser":5,"maxConcurrentMatches":5}, ...}
```

`limits` is what the backend is enforcing right now. `queue.slots` is the hard
capacity from the environment. When those two disagree, the paragraph above is
why.

A bad value — zero, negative, a word — is ignored and the default is used
instead, with a line in the log. A limit of zero would otherwise lock everyone
out of a friends-only arena with no way back except editing the document again.
