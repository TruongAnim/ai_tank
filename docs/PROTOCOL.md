# Wire protocol

You only need this if you are writing a bot in a language that has no template
yet. The Javascript and Python templates already implement everything here.

Reference implementations: `Server/Network.js` (encoders), `Server/Game.js`
(`OnCommand`, `Get*Packet`), `Bots/Python/Client.py` (a from-scratch decoder).

## Transport

Plain WebSocket, no subprotocol:

```
ws://127.0.0.1:3011
```

Everything travels in **text frames**. There are no binary frames.

## The one thing that will trip you up

The protocol is binary, but it is transported as text. The server builds each
packet as a Javascript string where **every byte is one character with a code
point in 0..255**, then sends that string as a text frame — which encodes it as
**UTF-8**.

So a payload byte of `0x90` arrives on the wire as the two bytes `0xC2 0x90`.

If you read the frame as raw bytes, every value above 127 will be wrong — which
means essentially every float coordinate. The correct handling is:

- **Receiving:** decode the frame payload as UTF-8 into a string of code points,
  then read each code point as one byte.
- **Sending:** build a string of code points 0..255, then encode it as UTF-8.

You can sanity-check your implementation against a known packet:

```
UInt8(17) + Float32(10.5) + UInt16(400)

as code points : 17, 0, 0, 40, 65, 144, 1
on the wire    : 17, 0, 0, 40, 65, 194, 144, 1
                                   ^^^^^^^^ 144 became a 2-byte UTF-8 sequence
```

## Number encoding

All multi-byte numbers are **little-endian**. Floats are IEEE-754 single
precision.

| Type | Bytes |
|---|---|
| `UInt8` / `Int8` | 1 |
| `UInt16` / `Int16` | 2 |
| `Float32` | 4 |

## Packet framing

One WebSocket frame can hold **several commands back to back**. There is no
length field and no separator: you read a command id, then consume exactly the
payload that command defines, then repeat until the frame is exhausted.

```
[cmd][payload][cmd][payload][cmd][payload]...
```

This means an unknown command id is unrecoverable — you have lost your place in
the stream.

## Handshake

```
client                                server
  |------------- connect ------------->|
  |---- SEND_KEY(key) ---------------->|
  |<--- SEND_TEAM(team) + full sync ---|      only if the key matched
  |                                    |
  |<--- UPDATE_STATE(TANK_PLACEMENT) --|      once both players are in
  |---- CONTROL_PLACE x4 ------------->|
  |<--- full sync ---------------------|      the match starts
  |                                    |
  |<--- updates + REQUEST_CONTROL -----|      every loop, 10x per second
  |---- CONTROL_UPDATE / USE_POWERUP ->|
```

The key is what identifies you as a player: the server is started with
`-k <key1> <key2>`, and whoever sends `key1` becomes TEAM_1. A connection that
never sends a valid key still receives every broadcast but cannot act — that is
exactly what the Observer is.

**`REQUEST_CONTROL` is your cue.** It arrives at the end of each loop's update
and means "send your commands now". Commands that arrive late are applied to a
later loop.

## Server to client

| id | Command | Payload |
|---|---|---|
| 0 | `PING` | echoed back unchanged |
| 2 | `SEND_TEAM` | `UInt8` team |
| 3 | `UPDATE_STATE` | `UInt8` state |
| 4 | `UPDATE_MAP` | 484 x `UInt8`, see below |
| 5 | `UPDATE_TANK` | 22 bytes, see below |
| 6 | `UPDATE_BULLET` | 19 bytes, see below |
| 7 | `UPDATE_OBSTACLE` | `UInt8` id, `UInt8` x, `UInt8` y, `UInt8` hp |
| 8 | `UPDATE_BASE` | `UInt8` id, `UInt8` team, `UInt8` type, `UInt16` hp, `Float32` x, `Float32` y |
| 9 | `REQUEST_CONTROL` | none |
| 12 | `UPDATE_POWERUP` | `UInt8` id, `UInt8` active, `UInt8` type, `Float32` x, `Float32` y |
| 13 | `MATCH_RESULT` | `UInt8` result |
| 14 | `UPDATE_INVENTORY` | variable, see below |
| 15 | `UPDATE_TIME` | `Int16` loops remaining until the match ends |
| 17 | `UPDATE_STRIKE` | `UInt8` id, `UInt8` team, `UInt8` type, `UInt8` living, `UInt8` countdown, `Float32` x, `Float32` y |

### UPDATE_MAP

484 bytes of tile values, but written **column by column**, not row by row:

```
for x in 0..21:
    for y in 0..21:
        emit map[y * 22 + x]
```

### UPDATE_TANK (22 bytes)

```
UInt8   id
UInt8   team
UInt8   type
UInt16  hp
UInt8   direction
Float32 speed
UInt8   rate of fire
UInt8   cooldown remaining
UInt8   damage
UInt8   disabled          loops of EMP stun left
Float32 x
Float32 y
```

### UPDATE_BULLET (19 bytes)

```
UInt8   id
UInt8   live
UInt8   team
UInt8   type
UInt8   direction
Float32 speed
UInt8   damage
UInt8   hit flag          set on the frame it died, so the Observer can spark
Float32 x
Float32 y
```

### UPDATE_INVENTORY

```
UInt8 count1, then count1 x UInt8 power-up ids   (TEAM_1)
UInt8 count2, then count2 x UInt8 power-up ids   (TEAM_2)
```

## Client to server

| id | Command | Payload |
|---|---|---|
| 0 | `PING` | anything, echoed back |
| 1 | `SEND_KEY` | `Int8` key |
| 10 | `CONTROL_PLACE` | `UInt8` type, `UInt8` x, `UInt8` y |
| 11 | `CONTROL_UPDATE` | `UInt8` tank id, `UInt8` direction, `UInt8` move, `UInt8` shoot |
| 16 | `CONTROL_USE_POWERUP` | `UInt8` powerup, `Float32` x, `Float32` y |

`CONTROL_UPDATE` is one-shot: it applies to the current loop only. A tank you do
not command this loop stands still this loop. Direction values outside 1..4 are
ignored, which is how you say "keep facing the same way".

Anything the server does not recognise makes it log an invalid command and drop
the rest of the packet, so keep your offsets exact.

## Bandwidth optimisation

Objects carry a dirty flag on the server and are only serialised when they
change. A freshly connected client gets a **full sync** — every object, forced —
and after that only deltas. If your bot keeps no state between loops, it will
see an almost empty packet most loops.

## Enum values

| State | | Result | | Direction | | Tank | | Power-up | |
|---|---|---|---|---|---|---|---|---|---|
| WAITING | 0 | NOT_FINISH | 0 | UP | 1 | LIGHT | 1 | AIRSTRIKE | 1 |
| PLACEMENT | 1 | TEAM_1_WIN | 1 | RIGHT | 2 | MEDIUM | 2 | EMP | 2 |
| ACTION | 2 | TEAM_2_WIN | 2 | DOWN | 3 | HEAVY | 3 | | |
| SUDDEN_DEATH | 3 | DRAW | 3 | LEFT | 4 | | | | |
| FINISHED | 4 | BAD_DRAW | 4 | | | | | | |

Teams are `TEAM_1 = 1` and `TEAM_2 = 2`. Bases are `MAIN = 1`, `SIDE = 2`.

## Replay files

A `.glr` file is the exact stream the server broadcast, with each loop's packet
prefixed by its length:

```
[UInt16 length][packet][UInt16 length][packet]...
```

The file itself is written with `Buffer.from(string)`, so it is **UTF-8 on disk**
for the same reason the frames are. Read it back as UTF-8 and you recover the
original code points.

`scripts/replay.js` is a working decoder in about 150 lines if you want a
concrete example.
