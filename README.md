# Table football

A competitive table football game for the browser. This is the first playable
prototype: one player against a still table.

## Run it

Needs [Bun](https://bun.sh) 1.3 or newer and a desktop browser with a mouse.

```bash
bun install
bun dev        # http://localhost:3000, set PORT to change it
```

`bun run start` serves the optimised build. `bun test` and `bun run typecheck` check the code.

The mouse acceleration of the system stays off. That needs Chrome or Edge on Windows or macOS.

## Controls

Both sides have their four rows. `1` to `4` pick a rod. Moving the mouse up and
down slides it, and moving it left and right turns it. The rod you
picked before it goes to the keyboard, so you play two rods at once, like with two
hands. No mouse button is needed.

| Input | What it does |
| --- | --- |
| `1` to `4` | Pick the rod for the mouse. The one before it goes to the keys |
| Mouse up / down | Slide the rod |
| Mouse left / right | Turn the rod |
| `W` / `S` | Slide the keyboard rod up / down |
| Shift + `W` / `S` | Slide it slowly, for small adjustments |
| `R` | Throw the ball into the middle |
| `T` | Put the ball back at the start |
| Esc | Open or close the settings. The game runs while they are closed |

The keyboard rod keeps the angle the mouse left it at. A slide starts at 0.25 m/s and
reaches 1.2 m/s after 0.2 s. With Shift it stays at 0.1 m/s. The numbers are in
`src/client/input/key-row.ts`.

The foot goes where the mouse puts it, and the ball leaves at the speed of the
foot. There is no speed boost. Pushing at 1 m/s gives a ball at 1 m/s, sideways or
forwards. From then on only physics acts:

- A struck ball slides first. Friction with the pitch sets it rolling, which costs it up
  to 2/7 of its speed, as on a real table. Then rolling resistance and air slow it down.
- A ball that hits a held figure comes back with about half its speed, and one that hits
  a wall with about 70%. A figure nobody holds gives way and takes most of the hit.
- Spin is real: friction with the pitch, the walls and the figures creates and uses it.
- Pressing the sole on the ball traps it. It then rolls sideways at half the speed of the
  sole, like any ball between two flat surfaces, until the sole runs off it.
- A ball caught between a foot and a wall stops the rod.
- The foot is a wedge that tapers to a narrow toe, as on professional tables. Its faces look
  slightly down, so they press the ball onto the pitch until the leg leans about 13 degrees.
- The ball has weight and height. An upright kick keeps it low. Scooping a ball that lies
  further ahead lifts it, and a hard scoop can send it over the wall. It bounces off the
  pitch, the rods, the figures, the rails and the crossbar.
- A row has weight. The foot can speed up by 125 m/s every second and falls behind a quicker
  hand, then catches up without going faster than the hand did. The hardest shot therefore
  depends on how far the foot was wound up, about 5 m/s from 5 cm, and not on the DPI of the
  mouse or the sensitivity. Slowing down is not limited.
- The ball and the feet go no faster than 10 m/s. A ball that hits the body of a figure
  drops off it, because the rod gives way.
- The table has the proportions of a real full-size one: a pitch of 1200 by 680 mm, rows
  150 mm apart, bars 77 mm above the pitch and feet that reach 73 mm down. Feet of facing
  rows therefore pass each other with 4 mm to spare.
- A ball that leaves the table, comes to lie on a rail, or stops in the 14 mm strip halfway
  between two rows, where no foot reaches, is out of play. Nobody scores. A goal counts once the middle of the ball is over the line,
  under the crossbar.

The toss is the only random element. It comes with `R`, after every goal and when the ball has
left play. The ball drops into the middle and rolls towards one of the goals. Its starting
speed is random, and with it the place where it stops if nobody touches it. For each team that
is row 3 in about 24% of the tosses, row 4 in 17%, row 2 in 7% and row 1 in 2%. The ball leaves
in a direction that is free of figures at that moment, but players can still get in its way.
The curve is at the top of `src/core/toss.ts`. The simulation itself draws nothing: it gets one
random number, so the same number gives the same toss.

A row can turn a full 360 degrees in one swing. A row that is let go keeps moving until
its bearings stop it.

The settings have three tabs: every key, the mouse sensitivity from 0 to 1, and one for your
team, the team colours and the ball. A plain ball, or the blocks on the dice, can have any
colour that no team has. All colours are set at the top of `src/client/palette.ts`, and so is
the list of those that players can pick. The key list is in `src/client/keybinds.ts`.
`src/client/menu-blocks.ts` draws a 3D block behind each menu element. The font, Jersey 25,
comes from Google Fonts, so without a connection the menu falls back to a system font.

Sensitivity changes how far the foot goes for a mouse movement, and nothing else in the
physics. Every 0.25 more doubles it.

## How it works

| Folder | What it holds |
| --- | --- |
| `src/core` | The simulation: no DOM, no three.js, no clock. Runs unchanged in the browser and in Bun |
| `src/client` | three.js view, input and controls |
| `src/server` | Bun server that serves the page |

**Ticks.** The simulation advances at 480 Hz from the previous state and one
`TickInput`: slide, spin and hold for each of the 8 rods, as 16-bit integers. The
display interpolates between the last two ticks.

**Exact repeatability.** The state is one `Int32Array` in fixed point. Within a tick
the solver uses ordinary Numbers, but only `+ - * /`, which ECMAScript defines
exactly. `sin`, `cos` and `sqrt` are built from those in `core/math.ts`, because the
built-in ones may differ between engines. This keeps the collision code readable and
needs no fixed-point multiplication. A test rejects any other `Math` function in the core.

**Collisions.** The ball is swept through each tick: the solver never advances
further than the distance at which the ball could touch a moving foot, a wall or a post.

**Contacts.** Everything the ball touches at one moment is solved together: figures, walls
and the pitch each give a normal impulse and Coulomb friction. Trapping, wedging, spin and
rolling all come out of that one solver. The constants are real quantities in
`core/constants.ts`; the bounce and friction values are estimates.

**One simplification** keeps kicks at mouse speed: a held foot passes on its own speed
without bounce, and only the speed the ball brings along bounces. By the book, a foot
that returns half of an incoming ball's speed would also kick a still ball at 1.5 times
its own speed.

**Mouse.** Each mouse sample carries its own time and is played back over the time it was
measured in, so a flick is the same on any display and with a 125 Hz or a 1000 Hz mouse.
A slow hand sends single counts with pauses in between, and some browsers report their
times only roughly. The foot therefore glides after the hand (`input/rod-controls.ts`), so
it pushes the ball evenly instead of knocking it away. In slow movement it is a few
hundredths of a second behind, and the faster the hand, the shorter the delay.
`input/foot-travel.ts` turns mouse distance into a rod angle so that the ball in front of
the foot moves by that distance, whatever the lean.

**Hashes.** Tests lock the simulation with hashes of finished runs. Raise `PHYSICS_VERSION` when a change alters results.

## Room for online play

The controls (`src/client/input/rod-controls.ts`) turn keys and mouse movement into a
slide, spin and hold for each rod. The simulation takes a separate slide and spin for
every rod in the same tick, so the mouse and the keys can move two rods together.

Input addresses rods rather than players, so up to four players can each send the
commands of the rods they own. The state is small (88 integers), cheap to copy and
hashable, which is what a server-authoritative game with rollback needs. None of
the networking exists yet.
