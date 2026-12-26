# pilkarzyk context

This file is a working summary of the whole project: what it is, how it is built, how play currently behaves, and what is still unfinished.

## What this is

`pilkarzyk` is a browser table-football game. The current prototype is one human player against a still table. The other side’s rods stay where they are unless a hit moves a free row.

The player picks one of their four rods, slides it with mouse up/down, and turns it with mouse left/right. No mouse button is needed. Shift also moves the previously picked rod.

A match is first to 10. After a goal the ball pauses, then returns to its spot. At 10 the score stays until the ball returns, then both scores reset.

## How to run

Needs Bun 1.3 or newer and a desktop browser with a mouse. Mouse acceleration should stay off; that needs Chrome or Edge on Windows or macOS.

```bash
bun install
bun dev          # http://localhost:3000, PORT overrides the port
bun run start    # production serve
bun test
bun run typecheck
```

Play currently uses sensitivity `0.10` mm per mouse count and a ball-speed cap of `7` m/s. The engine defaults in `src/core/tune.ts` are still `mouseMm: 0.15` and `maxSpeed: 20`. Tests that lock hashes use the play tune unless a case says otherwise.

## Layout of the repo

| Path | Role |
| --- | --- |
| `src/core` | Deterministic simulation. No DOM, no three.js, no clock. Runs in the browser and in Bun. |
| `src/client` | three.js table, menu, pointer-lock input, and the 240 Hz game loop. |
| `src/server` | Bun server that serves the page. |
| `tests` | Collision, contact, snake-shot, rod-hold, controls, tune, determinism, and physics-lock tests. |
| `README.md` | Short player and architecture notes. |

Core files:

- `constants.ts` — table size, rod layout, masses, bounce, friction, `PHYSICS_VERSION`
- `state.ts` — one `Int32Array` of 66 integers
- `input.ts` — `TickInput`: slide, spin, hold for each of 8 rods
- `tune.ts` — live physics parameters the sim reads
- `collision.ts` — ball vs rounded foot, walls, posts, goal backs
- `step.ts` — one tick: move rods, sweep the ball, resolve contacts, roll, score
- `math.ts` — rebuilt `sin` / `cos` / `sqrt` from exact `+ - * /`
- `hash.ts` — 16-hex fingerprint of a state
- `start.ts` — new-game layout, ball in front of team_1 attack

Client files:

- `main.ts` — menu, pointer lock, play keys, frame loop
- `game.ts` — wall clock to fixed ticks, interpolation pair of states
- `scene.ts` — three.js table, figures, held-rod colours, cube scoreboards
- `settings.ts` — localStorage: team, sensitivity, team colours
- `input/queue.ts` — timestamped keys and coalesced mouse samples
- `input/rod-controls.ts` — keys and mouse to per-rod slide/spin/hold

## Coordinates and table

Lengths are millimetres. Simulation `x` runs from the team_1 goal (`-`) to the team_2 goal (`+`). `y` is across the table. `z` is up from the pitch. The three.js view maps `(x, y, z)` to `(x, z, y)`, so team_1 stands at `+z` and team_2 at `-z`. Each player sees the enemy goal on the right.

Important sizes:

- Field half-length `560`, half-width `340`
- Goal half-width `100`, goal depth `90`
- Ball radius `17.5`
- Rod height `88`, leg length `84`
- Foot half-width `11`, half-thickness `6`, edge radius `2`

Eight rods, team_1 then team_2 from the team_1 goal:

| Rod | Team | x | Figures | Travel |
| --- | --- | --- | --- | --- |
| 0 | team_1 | -490 | 1 goalkeeper | 120 |
| 1 | team_1 | -350 | 2 defence | 200 |
| 2 | team_2 | -210 | 3 attack | 130 |
| 3 | team_1 | -70 | 5 midfield | 80 |
| 4 | team_2 | 70 | 5 midfield | 80 |
| 5 | team_1 | 210 | 3 attack | 130 |
| 6 | team_2 | 350 | 2 defence | 200 |
| 7 | team_2 | 490 | 1 goalkeeper | 120 |

Keys `1`–`4` pick goalkeeper, defence, midfield, attack for the chosen team. A new game puts the ball just in front of team_1’s middle attacker: `[237, 0]`.

## Simulation

The sim advances at 240 Hz. `step(state, input)` is a pure tick: previous state plus one `TickInput`. The client interpolates between the last two ticks for display.

State is fixed point. Positions and linear velocities use 65536 units per mm. Rod angles use `2^24` units per turn. Spin inputs are coarser so they fit in 16 bits. Inside a tick the solver uses ordinary Numbers, but only `+ - * /` plus `Math.abs/floor/min/max/imul`. Built-in `Math.sin`, `cos`, and `sqrt` are banned in core because engines may differ. A determinism test scans `src/core` for that.

The ball is swept through the tick. The solver never advances farther than the distance at which the ball could touch a moving foot, wall, or post. Soft contacts apply their impulse once per tick so later passes do not stack it.

Held rods follow the commanded slide and spin closely and resist a hit. Free rods can slide and turn from a hit, keep leftover motion, and are not pulled upright. Row mass and inertia stay the same in both cases.

Figure contact:

- The foot is a rounded box. A flat face stays flat; a corner follows the rounded edge.
- Closing speed sets the normal impulse. Below the soft-speed limit the push grows with the square of closing speed. Harder hits bounce more.
- Friction is limited by that normal impulse and uses slip at the contact point, including ball spin and rod rotation.
- Current `FOOT_FRICTION` is `0.4`. Friction acts only when `normalImpulse > 0`. A held sole on top of the ball gets an extra pinch load so snake-shot contact can keep friction. A side or face graze with no closing speed gets no rest load, so a gentle slide along the face does not carry the ball.
- Holding a figure against the ball is not supposed to drag it along. After contact the ball keeps its own motion.
- A leaning sole can trap the ball against the table. A slow lean can bring the ball under the figure. A small slide then moves the trapped ball. Leaning back releases it. A fast move from the trap shoots.

Table motion: rolling friction and drag, stronger drag in the goal. Raised corners push the ball back into reach. Walls bounce and keep a little less speed. The goal back barely bounces so a scored ball stays in.

`PHYSICS_VERSION` is `29`. Bump it whenever a change alters simulation results, and update the locked hashes in `tests/determinism.test.ts` and `tests/physics-lock.test.ts`.

## Play, menu, and view

Pointer lock starts play. Esc leaves play and returns to the menu. Esc on the menu starts play again, except the Esc that just left play.

During play:

- `1`–`4` pick a rod
- mouse up/down slides, left/right turns
- Shift moves the previous rod too
- `R` retries the saved situation
- `T` resets the ball to the start spot
- `F` saves the current moment for `R`

The menu has Play, control notes, a sensitivity slider (`0.05`–`1.00` mm per count), team choice, and RGB pickers for both team colours. Settings persist in `localStorage` under `pilkarzyk-settings`. Older saves that stored `mouseMm` still load as sensitivity.

Default team colours are `#17181b` and `#7df02a`. Near-black colours are lifted for menu text. The picked rod is orange, the previous rod is cyan, and an enemy held rod is pink.

Each team has a 10-cube scoreboard on a short rod behind that team’s goal. Cubes have no numbers. There is no top score overlay. Scored cubes take the team colour and pack toward the defending player’s left; unused cubes stay grey on the other side. The newest scored cube slides across.

The table is extended slightly so those score rods sit behind the goals. Camera and lighting live in `scene.ts`. The scene is display-only; it never writes simulation state.

## Tests

`bun test` is the main check. Useful files:

- `collision.test.ts` — walls, goals, tunnelling, wild play, ball stays out of figures
- `contact.test.ts` — face, side, corner, soft hits, no carry on a gentle face slide
- `snake.test.ts` — lean trap, small slide, release, shot from the trap
- `rod-hold.test.ts` — held vs free resistance, spin after a free hit
- `controls.test.ts` — rod picking, Shift, settings migration
- `tune.test.ts` — mouse-ball, max speed, hold parameters
- `determinism.test.ts` — repeatable hashes, snapshot resume, core purity
- `physics-lock.test.ts` — named scenes keep locked hashes; each tune key must change some scene

When physics results change, update those hashes and `PHYSICS_VERSION`.

## Current branch

Work is on `cursor/goal-scoreboard-6332`, tracking `github/cursor/goal-scoreboard-6332`. `main` is at the team-colours merge.

Recent history on this branch:

- cube scoreboards behind the goals, then numbers and the top overlay removed
- default sensitivity `0.10` and play ball cap `7` m/s
- a face-friction experiment that let a resting ball travel with a sliding figure, then reverted

The live contact rule is the pre-experiment one: a gentle slide along the face does not carry the ball.

## What is not built

Online play is designed for, not implemented. Input addresses rods, not players. The state is small, copyable, and hashable, which is what a server-authoritative game with rollback would need. There is no networking, no second human, and no AI opponent.

The enemy table is still. Only the chosen team’s rods are driven by the mouse.

## Physics notes that keep coming back

These are the constraints later contact work has had to respect:

- no artificial attraction, magnetic hold, positional lock, or scripted carrying
- a graze should stay a graze; friction follows the normal impulse
- side, corner, and front hits must still send the ball away
- low-speed rolling, snake-shot trap, and linear/angular momentum transfer must stay
- held and unheld rows must keep their different resistance
- the ball must remain independent after contact breaks

A later attempt to make a ball resting on the side of a figure travel with a slow slide was reverted. The current sim still treats that gentle face slide as a non-carry contact.
