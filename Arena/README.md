# Arena

Drop the two bots you want to pit against each other in here, named `P1` and `P2`.
The file extension tells the launcher how to run them:

| File | Runs as |
|---|---|
| `P1.js` | `node P1.js` |
| `P1.py` | `python3 P1.py` |
| `P1.exe` | native executable (Windows) |
| `P1.jar` | `java -jar P1.jar` (also needs `tyrus-standalone-client-1.10.jar` here) |

`P1` always plays **TEAM_1** (left side, key 30) and `P2` plays **TEAM_2**
(right side, key 11). Mixing languages is fine, for example `P1.py` vs `P2.js`.

A Python bot also needs the `PyWS` folder. Either copy `Bots/Python/PyWS` next to
`P1.py`, or leave it where it is - the bot looks for it in the SDK too.

Then, from the repository root:

```bash
scripts/match.sh          # macOS / Linux
scripts\match.bat         # Windows
```

Everything in this folder is ignored by git except this file, so your bots stay
out of version control.
