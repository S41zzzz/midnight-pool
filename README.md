# Midnight Pool

A pixel-art 3D 8-ball game that runs in the browser. Play the computer or practice solo in a dim bar, with a physics model written for this project rather than taken from an engine.

![The table before the break](docs/table.jpg)

![The table on a phone](docs/phone.jpg)

![Physics view showing predicted paths](docs/physics.jpg)

Live demo: https://midnight-pool.apps.grok.bot

## Play

```bash
npm install
npm run dev
```

Open the local URL Vite prints. The production build is `npm run build`, then `npm run preview`.

If the browser cannot start WebGL, the page says so instead of showing a blank canvas.

## Controls

| Action | Mouse and touch | Keyboard |
| --- | --- | --- |
| Aim | Drag on the cloth | Left and Right arrows |
| Power | Power slider | Up and Down arrows |
| Strike point | Cue button, then drag the diagram | Focus the diagram, then arrow keys |
| Shoot | Shoot button | Enter |
| Physics view | Menu, then Physics view | P |
| Camera | The view button names the view it switches to | — |
| Game sounds, music, bar noise | Menu switches | M toggles game sounds |
| Place the cue ball | Tap the cloth when the status asks | — |
| Restart | Menu, then Restart | — |

Play on the title screen starts the table and the sound. During a rack the screen keeps a small scoreboard, the power slider, Shoot, the view button, and Menu. Mode, level, physics, sound, rules, and restart are in that menu.

Player versus computer is the default. Solo practice stays in the Mode menu. Easy, Medium, and Hard are in the Level menu, and Medium is the default.

The camera button switches between two views, and the choice is remembered. Behind ball is the default: a low seat behind the cue ball that looks along the aim and turns as the aim changes. After the hit it eases back a little to follow the play, then settles behind the cue ball again. The computer's turn uses the same seat along the computer's aim. Top view looks straight down, shows the whole table as large as the free space allows, and lays the long side along the longer screen direction. The lamp is hidden in the top view. The top view does not move. If the system asks for reduced motion, the game starts in the top view. While you drag to aim in the behind-ball view, the camera holds still so the cloth stays under your finger. The last ball still finishes in slow motion, without moving the camera to another seat.

The table keeps a retro pixel feel with finer detail: black bevelled rails, dark brass diamond sights, bronze pocket trim, and a deep oxblood cloth with a head string and a foot spot. A warm overhead lamp lights the table, and the rest of the room stays dim. Balls are drawn at full resolution with saturated colours, a white cap on every stripe, a numbered spot, a highlight, and a soft shadow, so solids, stripes, and the 8 stay readable in both views. The aim guide runs from the cue ball to the first ball it will touch, or to the cushion if the aim misses, and marks the contact with a ghost ring and a short line for the object ball. A dashed coral line means that ball is not a legal target. Behind the ball, the room is a red-and-black speakeasy: crimson panelling, backlit bottle shelves, a bartender station at the foot of the table, framed pictures, a wall cue rack, dark leather chairs, and painterly figures with a small red accent. Bottles and glasses sit on a shelf, counter, or rack. Top view keeps the cloth clear and shows soft shadows on the floor around the table. Reduced motion leaves the people still.

Sound starts after Play, or after the first tap if the title screen is already gone. Music, bar noise, and game sounds each have a remembered switch. The late-night jazz, with walking bass, brushed drums, and a saxophone lead, and the bar murmur are generated in the browser, sit under the ball sounds, fade in, and pause while the tab is hidden.

On a phone held upright, the long side of the table runs up the screen. A coarse pointer or a narrow window uses a smaller shadow map, slightly simpler ball meshes, and a pixel ratio capped at 1.25. A wide window still follows the screen, capped at 2.

## 8-ball

Player versus computer uses two-player 8-ball. Solo practice uses the same fouls and groups, but a miss leaves you at the table and a foul gives you ball in hand.

1. Break from the head string. The table stays open even if balls drop. A legal pot on the break keeps the breaker at the table.
2. If the 8 falls on the break, it is spotted on the foot spot, or the nearest free point toward the foot rail. A scratch on the break gives the other player ball in hand behind the head string.
3. After the break, the first solid or stripe legally pocketed gives that shooter the group. The other player gets the other group. If both groups drop on that shot, the first one into a pocket decides. A foul assigns no group.
4. A legal pot of your own ball keeps you at the table. Otherwise the turn passes. Balls stay down for the group they belong to, whoever potted them.
5. Fouls: scratch, no ball hit, wrong ball first, or no rail and no pocket after contact. A foul gives the other player ball in hand.
6. Clear your group, then pocket the 8 without a foul to win. Pocketing the 8 early, or on a foul, loses the rack and the other player wins.
7. Pockets are not called.
8. Rematch keeps the session rack count and gives the break to the other player.

The scoreboard shows both names, whose turn it is, each group, and small numbered ball icons. While the table is open, the icons are the balls still up. After the groups are set, each side shows its own balls. Solids are plain discs and stripes are banded. The same rules are in the Rules panel.

## How the computer decides

The computer reads the same table the player sees and returns a cue angle, speed, and strike point. It never moves a ball itself. The shot then runs through the same physics and rules as a human shot.

It looks for a legal pot by aiming through the ghost-ball line for each legal ball and pocket, then checking that path and the path to the pocket. A short search with the real physics nudges the aim and the pace until that simulation drops the ball without a scratch. It prefers a leave that still offers another shot. If no pot holds up, it plays a safety that hits a legal ball and sends something to a rail. If that fails too, it still hits a legal ball, so the turn cannot stall.

Easy, Medium, and Hard use the same planner. The difference is the error added after the shot is chosen. The error grows with cut angle and distance, and it is drawn from a seeded random source, so the same seed repeats the same shot. On its turn the computer pauses, lines the cue up, takes two practice strokes, and then strikes. The planned shot is kept even when planning finishes during the pause, so the cue still moves after "Computer is lining up the shot." If planning is still running at six seconds, the computer shoots the best legal shot found so far. Human controls stay locked until the balls stop.

With ball in hand it places the cue ball on a free spot that leaves a makeable shot, behind the head string after a break foul.

## How the physics works

The simulation is a pure TypeScript module in `src/physics`. It has no DOM and no Three.js, so the tests run it headlessly. The renderer only reads ball positions and spin.

The table is the xy plane. Each ball has a position, a linear velocity, and an angular velocity. `wz` is sidespin. `wx` and `wy` are the spin that cloth friction builds or removes.

**Slide, then roll.** The cloth touches the ball at the bottom. The slip velocity of that contact point is

```text
u = (vx - R * wy, vy + R * wx)
```

While `|u|` is not zero, sliding friction points against the slip:

```text
a = -μ_slide * g * u / |u|
```

Friction also torques the ball, so the slip shrinks at `(7/2) μ_slide g`. A centre-ball stun therefore starts rolling after

```text
t = (2/7) |u| / (μ_slide g)
```

and, if nothing else hits it, is travelling at about `5/7` of its launch speed. After that the ball rolls, and a smaller rolling resistance brings it to rest.

**Draw, follow, and english.** A level cue sets speed along the aim line. Hitting above or below centre sets topspin or backspin:

```text
|ω| = (5/2) * (offset / R) * speed / R
```

Hitting at `2/5` of the radius above centre is the natural-roll height. After the cue ball hits an object ball, leftover backspin lets the cloth pull the cue ball backward. Leftover topspin drives it forward. A sideways hit sets `wz`.

**Collisions.** Ball-ball hits use equal mass and a restitution below 1, so the hit cannot add energy. A capped friction impulse gives a cut shot a little throw and can change sidespin. Linear momentum of the pair stays the same.

A rail reverses the normal speed with its own restitution. Friction along the rail depends on the ball's tangential speed and its sidespin, so english changes the rebound angle.

**Pockets.** The cushions stop short of each pocket. A circle at each jaw can kick a ball back onto the cloth. A ball is pocketed only after its centre crosses the cushion nose and enters the pocket's capture circle.

**Fast shots.** The stepper uses a fixed `1/480` second step and continuous collision checks inside each step. A full-power break cannot skip through a ball or a rail. The same inputs always produce the same resting positions: there is no random jitter in the rack or the shot.

## Tests

```bash
npm test
npm run test:e2e
npm run lint
npm run typecheck
```

Unit tests cover energy, momentum, slide-to-roll, draw, follow, english off a rail, tunnelling, pocketing, jaw rattles, determinism, two-player 8-ball rules, and the computer. The computer tests check that a seeded layout repeats, that planning does not edit the table, that stronger levels pot more often, and that computer-versus-computer racks finish. Playwright covers a human shot, the hand-over to the computer, the scoreboard, mode and level choice, rematch, and switching between the behind-ball and top views with a shot in each, at desktop, 390×844, and 844×390. GitHub Actions runs lint, type check, unit tests, the production build, and the end-to-end tests.

## Project structure

```text
src/physics/     Cloth motion, collisions, pockets, rack, prediction
src/game/        8-ball rules, computer opponent, turn timing, seeded random
src/render/      Three.js table, bar room, generated textures, camera
src/audio/       Synthesized collision sounds, late-night jazz, and bar noise
src/ui/          Scoreboard
src/main.ts      Input, shot loop, overlay
tests/           Headless physics and rules tests
e2e/             Browser tests
```

Textures, ball numbers, the bar, music, and sounds are generated in code. The jazz tune and the bar murmur are original to this project. The interface uses Pixelify Sans, licensed under the SIL Open Font License. The licence is in `public/fonts/OFL.txt`. There are no accounts or analytics. The room follows a red-and-black speakeasy: a tight table lamp, oxblood cloth, a bartender station, and painterly figures. Reference photographs guided the room, the bar, and the crowd; they are not shipped in the game.

## Known limits

- Motion stays on the cloth. Balls do not jump, and masse is not modelled.
- Cushion contact is treated as happening at ball-centre height. Sidespin changes the rebound; follow and draw into a rail are only approximate.
- A free ball with english does not curve. The curve shows up when the ball meets a rail.
- Pocket mouths and jaws are simplified circles and gaps, not the exact rubber profile of a tournament table.
- Ball numbers are painted on the spheres and turn as the balls roll. After a shot a number can face away from the camera until the ball turns again. On a phone the balls are small, so the colour and the stripe band matter more than the number.
- On a short landscape screen the top view fits the whole table, so the balls stay small. Stripe bands still show, but the numbers are hard to read.
- The overhead lamp lights the table. In the behind view the shade often stays hidden so it does not cover the cloth. The bartender station and the painterly crowd stay small and dim behind the rack.
- On a short landscape screen the menu scrolls to reach Restart and Close.
- The physics view predicts with the same stepper, sampled along the path. It is a guide for the shot you are lining up, not a second rules engine.
- On a slow frame the game catches up in fixed steps, capped so a background tab does not jump minutes ahead.

## Backlog

Small additions that fit in a day each:

- Add a shot clock and a personal best for clearing the rack.
- Let the player choose solids or stripes when both groups drop on the open table.
- Model the cushion contact above centre, so follow and draw change a rail rebound.
- Save the last rack in `localStorage` so a refresh does not lose the game.
- 9-ball, as a separate rules module.
- A replay of the last shot, stored as the shot inputs plus the starting state.
- Call the pocket before shooting the 8.
- Alternate cloth colours, kept as a visual option rather than a physics change.
- Trick shots: a few preset layouts, such as a straight pot, a bank, and a combination, with a retry of the same setup.

## Licence

MIT. Copyright (c) 2026 Sai Harshit Thota. See [LICENSE](LICENSE).
