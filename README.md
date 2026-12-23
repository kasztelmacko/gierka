# pilkarzyk

A competitive table football game for the browser. This is the first playable
prototype: one player with practice features.

## Run it

Needs [Bun](https://bun.sh) 1.3 or newer and a desktop browser with a mouse.

```bash
bun install
bun dev        # http://localhost:3000, set PORT to change it
```

`bun run start` serves the optimised build. `bun test` and `bun run typecheck` check the code.

Mouse movement without system acceleration needs Chrome or Edge on Windows or
macOS. Elsewhere the game uses normal mouse movement, and the readout says so.

## Controls

Each hand holds one rod. One of the two is selected and glows: the rod whose key
you pressed last, with either hand.

| Input | What it does |
| --- | --- |
| `1` `2` `3` `4` | Left hand takes keeper, defence, midfield, attack |
| `Z` `X` `C` `V` | Right hand takes keeper, defence, midfield, attack |
| `W` / `S` | Slide the left hand's rod away from you / towards you |
| `E` / `D` | Slide the right hand's rod away from you / towards you |
| Mouse | Turn the selected rod: pull left, flick right. Buttons do nothing |

Pressing the key of a rod you already hold only selects it. Taking the rod that
the other hand holds swaps the two. When the selection moves on, the previous rod
finishes the turn the mouse gave it and stays at that angle while it is in a hand,
so you can lift attack and then shoot under it from midfield. A rod in neither
hand swings upright.

The other keys are listed in the game's key help.

## How it works

| Folder | What it holds |
| --- | --- |
| `src/core` | The simulation: no DOM, no three.js, no clock. Runs unchanged in the browser and in Bun |
| `src/client` | three.js view, input, controls, practice features |
| `src/server` | Bun server: serves the page and re-runs recorded shots at `/api/verify` |

**Ticks.** The simulation advances at 240 Hz from the previous state and one
`TickInput`: slide, spin and hold for each of the 8 rods, as 16-bit integers. The
display interpolates between the last two ticks.

**Exact repeatability.** The state is one `Int32Array` in fixed point. Within a tick
the solver uses ordinary Numbers, but only `+ - * /`, which ECMAScript defines
exactly. `sin`, `cos` and `sqrt` are built from those in `core/math.ts`, because the
built-in ones may differ between engines. This keeps the collision code readable and
needs no fixed-point multiplication. A test rejects any other `Math` function in the core.

**Collisions.** The ball is swept through each tick: the solver never advances
further than the distance at which the ball could touch a moving foot, a wall or a post.

**Mouse.** Each mouse sample carries its own time and is put into the tick it belongs
to, so a flick is the same on a 60 Hz and a 240 Hz display. A rod follows the mouse
with a lag of about two ticks, which evens out the mouse's polling.

**Replays.** A recording is a start state, the inputs of each tick and the final state's
hash. After a replay (`P`) the page compares the hash, then asks Bun for its own.
Shots can be downloaded from the menu and checked with `bun run replay <file>`.
Raise `PHYSICS_VERSION` when a change alters results.

## Room for online play

The controls (`src/client/input/two-hands.ts`) turn keys and mouse movement into a
slide, spin and hold for each rod. The simulation takes a separate spin for every rod
in the same tick, although the controls now turn only one at a time.

Input addresses rods rather than players, so up to four players can each send the
commands of the rods they own. The state is small (55 integers), cheap to copy and
hashable, which is what a server-authoritative game with rollback needs. The server
already runs the same core. None of the networking exists yet.
