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

Mouse acceleration stays off. That needs Chrome or Edge on Windows or macOS.
The readout says whether the game got raw movement.

## Controls

This setup has one black attack figure and one green keeper. Moving the mouse up
and down slides the black rod, and moving it left and right turns it: pull left,
flick right. No mouse button is needed. The menu chooses whether the enemy row
is held or unheld, and `E` switches that during play.

| Input | What it does |
| --- | --- |
| Mouse up / down | Slide the black rod |
| Mouse left / right | Turn the black rod |
| `E` | Switch the enemy row between held and unheld |

A rod slides at the speed it is asked for, so it follows the mouse closely. The figure hits the ball as a solid body:
the contact direction and the relative speed set the impulse, and the ball then
rolls on its own. A gentle touch stays soft and can slide along the figure.
A harder hit bounces more. Friction follows the normal impulse, so a graze is
not treated as a kick. A hit on the side, the corner, or the front can all send
the ball away. A held handle resists that hit, and a free handle can slide and turn
from it. A free row is not pulled back upright. The ball keeps the speed and spin
the contact leaves it, and friction can change that spin. The row mass stays the same in both cases. Holding the figure against the
ball does not drag it along. A rod can
turn a full 360 degrees in one swing, including past the top. A wall takes a
little speed off the ball.

A hit draws the
velocity and a line that shows where that ball would roll and bounce, including
off either figure. The line updates when a figure slides or turns, so a body that
later sits in the way blocks the shot and a body that moves aside lets it
through. In vector mode the ball stays still. `V` switches to kick mode, where
the hit moves the ball and the same line follows the rolling ball. Arrow keys move the ball one pixel. The top left shows the
current mouse speed, the distance of the current stroke, and how long that
stroke has taken. At a hit it also keeps the mouse speed, distance, and time
from that stroke. The menu has a sensitivity slider, a Mouse DPI field, and the
enemy-row hold choice. `D` opens the dev center, where Max ball speed caps the
ball and the held and unheld resistance and damping sliders set how a hit moves
a row. The default cap is 10 m/s.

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
commands of the rods they own. The state is small (63 integers), cheap to copy and
hashable, which is what a server-authoritative game with rollback needs. The server
already runs the same core. None of the networking exists yet.
