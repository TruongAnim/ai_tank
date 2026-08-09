# AI Tank Battle

A bot programming arena. Two AI bots connect to a game server over WebSocket and
fight a 2 minute tank battle on a 20x20 map. You write the bot; the server is the
referee and decides who wins.

Originally the SDK for the Gameloft HAN AI-Contest 2016.

```
        Bot (you write this)                    Observer (watch it happen)
                 |                                        |
                 +---- WebSocket ---> Game Server <-------+
                                      10 loops/second
```

## Requirements

| | |
|---|---|
| **Node.js** | always required, the server runs on it |
| **Python 3.6+** | only if you write your bot in Python (no pip package needed) |
| A modern browser | only to watch matches in the Observer |

## Quick start

### The website

```bash
scripts/web.sh --local
```

Then open **http://127.0.0.1:5173**, click *Continue as Local Developer*, upload
a bot on your profile and challenge someone.

`--local` keeps everything in memory and never touches Firebase, which is the
fastest way to try things: no account, no setup, and nothing you do is kept.
Drop the flag to run against your real Firebase project once
[docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md) is done — then sign-in is
Google and the data survives a restart.

The script starts both halves and waits for the API before opening the frontend.
To run them yourself, in two terminals:

```bash
cd web/backend  && npm start     # API on 8080, relay on 8081
cd web/frontend && npm run dev    # site on 5173, proxies to the backend
```

### One match, no website

```bash
scripts/match.sh Bots/Python/Client.py Bots/Javascript/Client.js
```

Opens the Observer automatically. On Windows, put your bots in `Arena/` and run
`scripts\match.bat`.

## Writing a bot

Copy a template out of `Bots/` and edit the two functions at the bottom. Every
language uses the same function names, so you can port between them freely.

| Language | Template | Notes |
|---|---|---|
| Javascript | `Bots/Javascript/Client.js` | needs the `NodeWS` folder |
| Python | `Bots/Python/Client.py` | needs the `PyWS` folder |
| C++ | `Bots/C++/C++Template/` | Visual Studio only, see the note below |

You implement exactly two functions:

- **`OnPlaceTankRequest()`** — called once at the start. Call `PlaceTank(type, x, y)`
  four times to choose and position your tanks.
- **`Update()`** — called once per game loop, 10 times a second. Read the world
  with the `Get*` helpers, then issue `CommandTank(id, direction, move, shoot)`
  for each tank.

Everything above those functions is the protocol plumbing and can be ignored.

Helpers available inside `Update()`:

```
GetMyTeam()          GetMyTank(id)        GetEnemyTank(id)
GetTileAt(x, y)      GetObstacleList()    GetPowerUpList()
HasAirstrike()       HasEMP()             GetIncomingStrike()
CommandTank(...)     UseAirstrike(x, y)   UseEMP(x, y)
```

### Testing your bot

Put two bots in `Arena/` as `P1.*` and `P2.*` (see `Arena/README.md`), then:

```bash
scripts/match.sh
```

Or point the launcher straight at two files, mixing languages freely:

```bash
scripts/match.sh --headless Arena/my-bot.py Bots/Javascript/Client.js
```

To find out whether a change actually made your bot stronger, run the same
pairing many times and compare win rates:

```bash
scripts/benchmark.sh 20 Arena/my-bot.py Bots/Javascript/Client.js
```

One match is decided by a lot of chance, so a single win means very little.

### Reading a match afterwards

Every match writes a replay. Decode it into a readable timeline:

```bash
node scripts/replay.js Server/Replay/Last.glr
```

It also has `--json`, and `--field <name>` to pull out a single value for
scripting (`--field result`, `--field seconds`).

```
Frames  : 441  (44.1s of game time)
Result  : TEAM_2_WIN

Timeline
      1  state -> ACTION
    282  base T1#1 (side) destroyed
    416  tank T2#0 (Light) destroyed
    422  base T1#0 (MAIN) destroyed
    422  RESULT -> TEAM_2_WIN
```

Or watch it: open `Observer/indexReplay.html` through a local web server, which
replays `Server/Replay/Last.glr` frame by frame. Replays are generated output and
are not kept in git, so run one match before expecting that page to show
anything.

## Project layout

```
Arena/           bots you are currently testing (git-ignored)
Bots/            bot templates, one folder per language
  Javascript/    Client.js
  Python/        Client.py + PyWS (bundled WebSocket client)
  C++/           Visual Studio project
NodeWS/          WebSocket library, shared by the server and the JS bot
Observer/        browser client that renders a match, live or from a replay
Server/          the referee: game loop, rules, collision, replay writing
  Config/        Setting.js holds every balance number
  Objects/       Tank, Bullet, Base, Obstacle, PowerUp, Strike
docs/            game rules and the wire protocol
scripts/         launchers, benchmark, replay decoder
```

## Running the pieces by hand

```bash
# referee, keys 30 and 11 identify the two players
node Server/Server.js -h 127.0.0.1 -p 3011 -k 30 11 -r Server/Replay/Last.glr

# a bot per team
node Bots/Javascript/Client.js -h 127.0.0.1 -p 3011 -k 30    # TEAM_1
python3 Bots/Python/Client.py  -h 127.0.0.1 -p 3011 -k 11    # TEAM_2
```

No browser is needed — the Observer is a spectator, not a participant. The server
exits on its own when the match ends.

## Documentation

- [docs/GAME_RULES.md](docs/GAME_RULES.md) — map, tanks, power-ups, win conditions
- [docs/PROTOCOL.md](docs/PROTOCOL.md) — the binary protocol, if you want to write
  a bot in a language that has no template yet
- [docs/DOCKER.md](docs/DOCKER.md) — one container on a machine you own, plus a
  Cloudflare Tunnel to put it online. The short path.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — the same thing by hand on a VPS: the
  `botrunner` user, measured resource use, timeouts, serving replays
- [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md) — connecting the arena to a
  Firebase project for accounts and stored matches
- [docs/SETTINGS.md](docs/SETTINGS.md) — the two limits you can change from the
  Firebase console while it is running: bots per person, matches at once
- `docs/Website guide.doc` — the original contest handout

## Notes

- **Balance numbers live in `Server/Config/Setting.js`** and nowhere else. That
  file is the source of truth; `docs/GAME_RULES.md` mirrors it.
- `CONNECTION_TIMEOUT` and `PICK_TANK_TIMEOUT` in `Setting.js` are 5 seconds: a
  bot that fails to connect or to place its tanks in time forfeits, so a hung
  bot cannot hold a match open forever. Pass `-t <ms>` to `Server.js` to raise
  both while you debug a bot by hand — `scripts/match.sh` already does.
- `scripts/protocol-test.py` checks that malformed packets from a bot cannot
  take the server down. Run it after touching `Game.OnCommand`.
- `web/` holds the arena website that is being built on top of this SDK. The
  judge there runs matches without any of the shell scripts:
  `node web/backend/src/judge/cli.js <bot1> <bot2>`, and
  `node web/backend/test/judge.test.js` covers its failure paths.
- **The C++ template cannot be built outside Visual Studio on Windows.** The
  provided `AI_Template.exe` is a 32-bit Windows binary and the SDK ships only
  `.lib` files built by MSVC, with no source for them. On macOS or Linux, use the
  Javascript or Python template.
