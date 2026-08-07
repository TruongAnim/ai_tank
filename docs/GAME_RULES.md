# Game rules

Every number here is read from `Server/Config/Setting.js`. If the two ever
disagree, the code wins — change the code, then update this file.

## The map

- The map array is 22 x 22, but the outer ring is indestructible wall, so the
  playable area is **20 x 20 starting at (1, 1)**.
- **Coordinates refer to the centre of an object.** The centre of the first
  playable square is `x:1, y:1`, at the top left.
- Tanks and obstacles are 1 unit squares. Bases are 2 unit squares.
- Bullets are points with no size. A hit happens when the point is inside a
  square, or passes through it during a step.
- Tank movement resolves as: move, and if the new position overlaps something,
  put the tank back. There is no sliding along walls.

Tile types (`Enum.BLOCK_*`):

| Value | Tile |
|---|---|
| 0 | ground |
| 1 | water — blocks tanks, bullets fly over |
| 2 | hard obstacle — indestructible |
| 3 | soft obstacle — 100 HP, destructible |
| 4 | base |

## Units

Each team gets **4 tanks**, chosen freely from three types at placement time.
The three types are balanced to have similar DPS but very different feel.

| | HP | Speed (per loop) | Damage | Cooldown | DPS | Bullet speed |
|---|---|---|---|---|---|---|
| Light | 80 | 0.5 | 50 | 20 loops | 25 | 1.2 |
| Medium | 110 | 0.25 | 40 | 10 loops | 40 | 1.0 |
| Heavy | 170 | 0.2 | 7 | 2 loops | 35 | 0.8 |

Bases:

| | HP |
|---|---|
| Main base | 400 |
| Side base (x2) | 200 |

Soft obstacles have 100 HP.

## Placement

At the start each player places 4 tanks on integer coordinates. The server
rejects a placement that is out of the map, on an obstacle, on a base, on
another tank, or outside your half:

- **TEAM_1** must place at `x <= 7`
- **TEAM_2** must place at `x >= 14`

A rejected placement is simply dropped. Fail to place all 4 tanks before the
timeout and you lose the match.

## Friendly fire

- Your bullets **pass through your own tanks**.
- Your bullets **damage your own bases**. This is the single most common way a
  naive bot loses.
- Airstrike and EMP hit **everything** in the area, including your own units.

## Power-ups

- Spawn at match start and every 30 seconds after, at one of three bridges:
  `(10.5, 1.5)`, `(10.5, 10.5)`, `(10.5, 19.5)`.
- If all three spots are occupied, nothing new spawns.
- A power-up is picked up by whichever team has **more tanks** standing on it.
  Equal numbers means nobody takes it.
- Both types land **10 loops (1 second) after you call them**, which is enough
  warning for an alert opponent to drive away.

| | Effect | Radius |
|---|---|---|
| Airstrike | 60 damage | 3 units (**4 when testing against a base**) |
| EMP | disables tanks for 40 loops (4s) | 3 units |

An object is affected only if its **centre** is inside the circle.

## Timing

The server runs **10 loops per second**. The Observer interpolates to 60 FPS, so
what you see is smoother than what the server actually simulates.

| | |
|---|---|
| Normal time | 120 seconds (1200 loops) |
| Sudden death | 30 seconds (300 loops) |
| Maximum match length | 150 seconds |

## How a match ends

Checked in this order, every loop:

1. **A main base is destroyed** → the other team wins.
2. **All 4 tanks of a team are destroyed** → the other team wins.
3. **120 seconds elapse** → the team with more bases still standing wins.
4. **Still tied** → enter sudden death: all soft obstacles are removed, and the
   first team to destroy *any* enemy base wins.
5. **150 seconds elapse** → compare bases, then tanks. If still equal, the result
   is `DRAW` if anything at all was destroyed, otherwise `BAD_DRAW`.

If both teams lose their main base on the same loop, the tie-break in step 5 is
applied.
