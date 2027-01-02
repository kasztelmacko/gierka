# Table football

A competitive table football game for the browser, for playing alone or matches with
friends, 1v1, 1v2 or 2v2.

## Run it

Needs [Bun](https://bun.sh) 1.3 or newer, [Node](https://nodejs.org) 22 or newer and a desktop
browser with a mouse.

```bash
bun install
bun dev        # http://localhost:3000
```

`bun run build` makes the optimised version in `dist`, and `bun run start` runs it: one Node
program on port 3000 with the page and the rooms. `bun test` and `bun run typecheck` check the code.

For hosting there is a `Dockerfile`:

```bash
docker build -t table-football .
docker run -p 3000:3000 table-football
```

Rooms live in the memory of that one program, so run a single copy of it. A restart ends the matches.
Put it behind HTTPS: without it, browsers do not give the page the exact mouse samples.

The mouse acceleration of the system stays off. That needs Chrome or Edge on Windows or macOS.

Without GPU acceleration the game is slow, so the page shows such players how to turn it on when it
opens. Firefox does not tell when it is off, so there the notice may be missing.

## Controls

Both sides have their four rows. You play two rods at once, like with two hands: the primary
rod with the mouse and the secondary rod with the keyboard. `1` to `4` pick the primary rod, and
the one before it becomes the secondary. Moving the mouse up and down slides the primary rod, and
moving it left and right turns it. No mouse button is needed.

These are the usual keys. Each player can change them in the settings, and the browser remembers them
(`src/client/settings/keybinds.ts`). A key that is taken changes places with the old one. Fixed are Esc, the mouse
and Ctrl in the last line below.

`Q` and `E` pick both rods at once. These are the two presets, and players choose their rods in the settings. In a team of two they work only for the player who has those
rods. The rules are in `src/client/settings/presets.ts`.

| Input | What it does |
| --- | --- |
| `1` to `4` | Pick the primary rod. The one before it becomes the secondary |
| `Q` | Preset 1, at first primary rod 1, secondary rod 2 |
| `E` | Preset 2, at first primary rod 4, secondary rod 3 |
| Mouse up / down | Slide the primary rod |
| Mouse left / right | Turn the primary rod |
| `W` / `S` | Slide the secondary rod up / down |
| `A` / `D` | Flick the secondary rod left / right |
| Shift + `W` / `S` | Slide it slowly, for small adjustments |
| Shift + `A` / `D` | Tilt it slowly. It stays where you let go |
| `O` | Throw the ball into the middle |
| `P` | Playing alone: put the ball back at your attack |
| Esc | Open or close the settings |
| Tab | Hold it in a match to see the score and what each player did |
| Ctrl + `I` | Show or hide the frames per second and the ping |

The secondary rod slides from 0.3 m/s up to 1.2 m/s after 0.3 s, and glides after the keys as after the mouse. With Shift it stays at
0.1 m/s. `A` and `D` turn the leg for as long as they are held, all the way around if need
be, and it stays where the key is let go. The foot reaches 1 m/s after 0.07 s, so that is also the
speed of a shot, and a shorter tap only tilts the leg a little. With Shift it tilts slowly instead, by a few
degrees for a tap and quicker the longer the key is held, from 0.02 to 0.15 m/s. Shift can
be pressed or let go while the key is held.

Spinning a row around tires the hand that does it, on the keys as on the mouse. Each hand has its own strength.
Three quarters of a turn one way are free, and turning back starts a new turn, so shots, dribbling and quick
`A` and `D` to and fro never tire it. Only what a row turns beyond that does, and swipes or taps one way less
than 0.5 s apart count as one turn. After about one more full turn the hand gets slower, down to 0.2 m/s, and so
do its shots. A tired hand is back at full speed after 2 s without spinning and fully rested after 4 s. The number
of the row empties to show it, only to its own player. Picking another row does not help. Tilting with Shift and
sliding do not tire the hand. On the mouse the distance counts and not the time, so a high DPI does not help.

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
- A hard flick onto a trapped ball breaks its grip: the ball shoots out and the foot follows
  through. Below about 0.7 m/s the ball holds the foot back.
- A ball pinched between a foot and a wall holds the rod back and slips out to the side,
  faster the harder it is pressed and the further it is from the middle of the foot.
- The foot is a wedge that tapers to a narrow toe, as on professional tables. Its faces look
  slightly down, so they press the ball onto the pitch until the leg leans about 13 degrees.
- The ball has weight and height. An upright kick keeps it low. Scooping a ball that lies
  further ahead lifts it, and a hard scoop can send it over the wall. It bounces off the
  pitch, the rods, the figures, the rails and the crossbar.
- A row has weight. The foot can speed up by 125 m/s every second and falls behind a quicker
  hand, then catches up without going faster than the hand did. The hardest shot therefore
  depends on how far the foot was wound up, about 5 m/s from 5 cm, and not on the DPI of the
  mouse or the sensitivity. Slowing down is not limited.
- A pass from another row dies at the feet of a figure, because the leg bends and the row gives
  way in the hand. A heavier row, with more figures, takes up less, and a hard pass still bounces
  away. The ball bounces off the side of a figure more than off its front.
- The ball and the feet go no faster than 10 m/s. A ball that hits the body of a figure
  drops off it, because the rod gives way.
- The table has the proportions of a real full-size one: a pitch of 1200 by 680 mm, rows
  150 mm apart, bars 77 mm above the pitch and feet that reach 73 mm down. Feet of facing
  rows therefore pass each other with 4 mm to spare.
- A ball that leaves the table, comes to lie on a rail, or stops in the 14 mm strip halfway
  between two rows, where no foot reaches, is out of play. A slow ball rolls through that strip without
  braking, so that it seldom stops there, but nothing pushes it or turns it. Nobody scores. A goal counts once
  the middle of the ball is over the line, under the crossbar.

The toss is the only random element. It comes with `O`, after every goal and when the ball has
left play. The ball drops into the middle and rolls towards one of the goals. Its starting
speed is random, and with it the place where it stops if nobody touches it. For each team that
is row 3 in about 24% of the tosses, row 4 in 17%, row 2 in 7% and row 1 in 2%. The ball leaves
in a direction that is free of figures at that moment, but players can still get in its way.

During the countdown to the first toss there is no ball on the table.

After a goal, or when the ball has left play, a countdown of 3, 2, 1 comes before the toss.
All rows first glide back to the middle, upright, and then listen to the players again.

The curve of the toss is in `src/config.ts`. The simulation itself draws nothing: it gets one
random number, so the same number gives the same toss.

A row can turn a full 360 degrees in one swing. A row that is let go keeps moving until
its bearings stop it.

The page opens with a start menu: create a game or open the settings.
The settings have four tabs: the keybinds (split into row movement, presets and other), the mouse sensitivity from 0 to 1, the view, and the sound, with one volume for the ball and one for the effects (countdown and goals). The view has the height of
the player, from 150 to 210 cm, which raises or lowers the camera (`src/client/settings/player-height.ts`), and the colours of
the two rows in hand (`src/client/settings/row-colors.ts`), which are none of the team colours. The team colours, the
ball and the arena are picked in the lobby of a game, and the next game you create looks the same. A
team can have any colour but the two main ones of the game, and a plain ball, or the blocks on the
dice, any that no team has; the rules are in `src/net/look.ts`. The host also picks there whether a
goal with a full spin counts (see below). The arena is the plain table,
a backyard, a castle, a football stadium or a cyberpunk city. In all of
them the pitch, the walls and the goals are the same for a ball that stays low, and a ball that flies out lands on what
stands there: `src/core/arena.ts` has the solid shapes, and `src/client/table/comic` draws the scenery like a comic in
its own colours. All other colours are set at the top of `src/net/palette.ts`, and so is the list
of those that players can pick. The key list is in `src/client/settings/keybinds.ts`.
`src/client/ui/menu-blocks.ts` draws an inked 3D block behind each menu element, and
`MENU` in `palette.ts` has the colours of the menu and of the cards on the pitch. The fonts, Bangers and
Balsamiq Sans, come from Google Fonts, so without a connection the menu falls back to a system font.

The ball sounds like a light ball on solid wood: a hard, short knock on a figure, a duller one on a wall or the pitch, a short clank on a post or the crossbar, and
a soft rush like wind, with an echo, that follows its speed as it rolls. Harder hits are louder and brighter. After a goal the ball swishes into a net and drops, the same in every
arena, and the countdown has a note for each number and a higher one for the ball. There is no music.

There are no sound files: `src/client/sound` computes all sounds after the first click or key, in a worker, so that the page does
not stand still. `ball-waves.ts` and `effect-waves.ts` make them, `hit-finder.ts` finds the hits in the steps of the physics,
`match-cues.ts` tells when there is a goal or a countdown, and `speaker.ts` plays it all. How loud each one is stands in
`src/config.ts`.

Sensitivity changes how far the foot goes for a mouse movement, and nothing else in the
physics. Every 0.25 more doubles it.

## Play alone or with friends

"Create game" opens a lobby, and whoever opens its link lands in it. The lobby is on the pitch of the
chosen arena, which has no rows yet. It is empty at first, with a mark for the goalie and the attacker of
each team. A click on a free mark takes that place, and the player then stands there as a card with their
name, position and whether they are ready (`src/client/field/player-cards.ts`). The teams decide what is
played: 1v1, 1v2 or 2v2. A player who is alone in a team has all four rows. With two, the goalie has rows
1 and 2 and a view from above them, and the attacker rows 3 and 4. "Ask to swap" asks the teammate to
trade positions, and nothing changes before they agree. "Only watch" leaves the pitch. Up to eight people
can be in a lobby, and those without a place watch. The game settings open beside the pitch, which shows
the colours, the ball and the arena at once.

Everyone marks themselves ready with a click on their card, and again after changing the team or position. The host, who has been there longest, picks the colours, the ball, the arena and that
rule for everyone. Once all players are ready, the host starts the game: the rows drop in and the camera
flies to the player's place. In the settings, the host can take everyone back to the lobby, and anyone can
leave the game.

Whoever is alone in the lobby can start at once and plays with nobody at the rows of the other team.
Friends who open the link during such a game watch until the host takes everyone back to the lobby.

With "goals with a full 360° spin" on "foul", as in real table football, a goal does not count if the
row that shot it turned all the way around in one go, either before or after it hit the ball. The two are
not added up. Turning back or resting for 0.25 s ends a turn, so quick taps of `A` or `D` count as one long
one. After the foul the rows go back to the middle, and after the countdown the ball lies at the third row of
the other team. An own goal always counts. The rule is off by default and is in `src/server/spins.ts`.

With "ball at one row", from 1 to 30 seconds, a row that has the ball for longer loses it: the rows go back to the
middle, and a new ball is thrown in after the countdown. The ball belongs to the row it is closest to, touched or
not, and the time starts again when it gets to another row. A bar under the number of the row fills up meanwhile
and is red for the last 3 seconds. The limit is off
by default, which is 0 on the slider, and the rule is in `src/net/row-limit.ts`.

The first team with ten goals wins. Its players see "Victory" and the others "Defeat", and then the
players stand on the pitch as cards again (`src/client/field/result-cards.ts`), the winners higher. Each card has
a cube for every goal, the own goals, the fastest shot (for a goalie the saved shots) and the share of the
time with the ball, which `src/server/touches.ts` and `src/server/saves.ts` count. The best player, with the most goals after taking off own goals, has an
ice blue card. From there the host starts another match with the same teams or takes everyone to the lobby.

A match starts with a countdown and a toss. It goes on while a player has the settings open, and waits while one is
missing. A broken connection repairs itself, and loading the page again leads back into the match.
The place is kept for 30 seconds, but someone who watches may take it at once, from the settings.
`O` throws the ball in for everyone, `P` works only when one person plays alone.

Tab shows the role, goals, own goals and ping of everyone. A goal belongs to the last player who
touched the ball. If that was someone of the team that let it in, it is their own goal, unless they
only deflected a shot in the last half second. The rule is in `src/server/scorers.ts`.

Only the rows you can pick are numbered, with one colour for your primary row and one for your secondary.
The bars of these two rows have the same colours, on your own screen only.
Every row the other team holds has a number in a third colour, so nobody sees which of them is the
primary one. The colours are `ROW_COLORS` and `ENEMY_ROW` in `src/net/palette.ts`.

## Balancing

`src/config.ts` holds the numbers that balance the game: the rules of a match, the tired hand, the
speeds of the keys and the mouse, the weight of the rows, and how the ball rolls and bounces. They are
in m/s, mm and seconds, each with a note on what it does. Save the file, reload the page and start a
new game to try a change. The parts marked PHYSICS change the locked runs of the tests.

## How it works

| Folder | What it holds |
| --- | --- |
| `src/core` | The simulation: no DOM, no three.js, no clock. Runs unchanged in the browser and on the server. `step.ts` plays one tick, with the rows (`rods.ts`), the ball (`ball.ts`), what it touches (`gaps.ts`), bounce and friction (`impulses.ts`) and a ball that is trapped (`trapped.ts`) |
| `src/net` | What the server and the browsers share: rooms, seats, messages, colours and the running of a match |
| `src/client` | The page: `main.ts` ties it together and `online.ts` plays a match over the network. `style.css` holds the basics, and each folder has the styles of its own part |
| `src/client/sound` | The sounds of the match |
| `src/client/table` | The table, the ball and the arenas in three.js. `scene.ts` puts together the camera, the rows, the score and the arena, and `comic/printer.ts` draws them |
| `src/client/field` | The lobby and the screen after a match, with the players as cards on the pitch |
| `src/client/settings` | Keys, presets, row colours and the other settings |
| `src/client/input` | From the mouse and the keyboard to the rows |
| `src/client/hud` | Countdown, stats and meter over a match |
| `src/client/ui` | Building blocks of all menus |
| `src/server` | The rooms, on [Colyseus](https://colyseus.io) |

**Ticks.** The simulation advances at 480 Hz from the previous state and one
`TickInput`: slide, spin and hold for each of the 8 rods, as 16-bit integers.

**Exact repeatability.** The state is one `Int32Array` in fixed point. Within a tick
the solver uses ordinary Numbers, but only `+ - * /`, which ECMAScript defines
exactly. `sin`, `cos` and `sqrt` are built from those in `core/math.ts`, because the
built-in ones may differ between engines. This keeps the collision code readable and
needs no fixed-point multiplication. A test rejects any other `Math` function in the core.

**Collisions.** The ball is swept through each tick: the solver never advances
further than the distance at which the ball could touch a moving foot, a wall or a post.

**Contacts.** Everything the ball touches at one moment is solved together: figures, walls
and the pitch each give a normal impulse and Coulomb friction. Trapping, wedging, spin and
rolling all come out of that one solver. The constants are real quantities from
`config.ts` and `core/constants.ts`; the bounce and friction values are estimates.

**One simplification** keeps kicks at mouse speed: a held foot passes on its own speed
without bounce, and only the speed the ball brings along bounces. By the book, a foot
that returns half of an incoming ball's speed would also kick a still ball at 1.5 times
its own speed. A held row that gives way under an incoming ball takes speed from it, but the
foot is not seen to move, as the hand has it back at once.

**Mouse.** Each mouse sample carries its own time and is played back over the time it was
measured in, so a flick is the same on any display and with a 125 Hz or a 1000 Hz mouse.
A slow hand sends single counts with pauses in between, and some browsers report their
times only roughly. The foot therefore glides after the hand (`input/rod-controls.ts`), so
it pushes the ball evenly instead of knocking it away. In slow movement it is a few
hundredths of a second behind, and the faster the hand, the shorter the delay.
`input/foot-travel.ts` turns mouse distance into a rod angle so that the ball in front of
the foot moves by that distance, whatever the lean.

**Hashes.** Tests lock the simulation with hashes of finished runs. Raise `PHYSICS_VERSION` when a
change alters results.

## Online play

[Colyseus](https://colyseus.io) keeps the rooms, the connections and the state. It is open source
and runs inside the game's own server, so no other service is needed.

**One truth.** Only the server plays the match (`src/server/room.ts`). Players send the slide, spin
and hold of their own rows, 120 messages a second with four steps of the physics in each, and the
server ignores anything else. It sends everyone the same state 60 times a second.

**No waiting for the own hand.** Each browser runs the same physics ahead of the server
(`src/client/online.ts`). With every state that arrives, Colyseus goes back to it and plays the own
input that is still on its way again. The other rows are expected to go on as they moved last, for a
moment. What was guessed wrong glides to its right place.

**Uneven connections.** Messages wait at the server for their tick (`src/server/hearing.ts`). When
one is late the row stands still and catches up afterwards, so no hand movement gets lost.
