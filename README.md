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

Mouse acceleration is off by default, which needs Chrome or Edge on Windows or
macOS. Turn it on in the menu to use the system's mouse acceleration. The readout
says which one the game got.

## Controls

`1` to `4` pick a rod, which glows. Moving the mouse up and down slides it, and
moving it left and right turns it: pull left, flick right. No mouse button is needed.

| Input | What it does |
| --- | --- |
| `1` `2` `3` `4` | Pick keeper, defence, midfield, attack |
| Mouse up / down | Slide the picked rod |
| Mouse left / right | Turn the picked rod |
| `Shift` | Hold: the rod picked before slides and turns along with the picked one |

The rod picked before keeps its place, so you can lift attack, pick midfield and
shoot under it. Any other rod swings upright. A rod slides at the speed it is asked
for, so it follows the mouse closely. A foot that is only sliding carries the ball
at that same speed, so a slow pass stays slow. One mouse count moves the ball the
same distance up, down, left or right. A turn gives the ball that same mouse
travel, the same way a slide does, instead of the slower speed of the touching
point on the rotating body. A pixel-slow turn keeps the ball with the
figure instead of kicking it away. On a small tilt, a slight touch passes that
same mouse travel to the ball. At the end of the body's range the
figure loses contact and leaves the ball where it can still be reached, instead
of kicking it further out. Sliding with the ball on the leg carries
it along the rod and adds only a little speed the other way. A hit on the corner
of the leg sends the ball toward that corner. A rod can turn a full 360 degrees in one
swing, including past the top. A wall takes a little speed off the ball.

This branch is a measurement setup: one row and one figure. A hit draws the
velocity and a line that shows where that ball would roll and bounce, including
off the figure. The line updates when the figure slides or turns, so a body that
later sits in the way blocks the shot and a body that moves aside lets it
through. In vector mode the ball stays still. `V` switches to kick mode, where
the hit moves the ball and the same line follows the rolling ball. Arrow keys move the ball one pixel. The top left shows the
current mouse speed, the distance of the current stroke, and how long that
stroke has taken. At a hit it also keeps the mouse speed, distance, and time
from that stroke. The menu has a sensitivity slider and a Mouse DPI field. `D`
opens the dev center, where Max ball speed scales every ball speed into a range
from 0 up to the chosen top. The default range is 0 to 10 m/s.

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
to, so a flick is the same on a 60 Hz and a 240 Hz display. A held rod turns as far
as the mouse asked in that tick, so the foot keeps up with the mouse.

**Replays.** A recording is a start state, the inputs of each tick and the final state's
hash. A saved shot can be checked with `bun run replay <file>`.
Raise `PHYSICS_VERSION` when a change alters results.

## Room for online play

The controls (`src/client/input/rod-controls.ts`) turn keys and mouse movement into a
slide, spin and hold for each rod. The simulation takes a separate slide and spin for
every rod in the same tick, so holding Shift can move two rods together.

Input addresses rods rather than players, so up to four players can each send the
commands of the rods they own. The state is small (55 integers), cheap to copy and
hashable, which is what a server-authoritative game with rollback needs. The server
already runs the same core. None of the networking exists yet.
