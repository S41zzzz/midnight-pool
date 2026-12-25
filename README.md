# Midnight Pool

A realistic 3D 8-ball game that runs in the browser. One table, one warm lamp, and a physics model written for this project rather than taken from an engine.

![Break from the head string](docs/break.gif)

![The table before the break](docs/table.jpg)

![Physics view showing predicted paths](docs/physics.jpg)

Live demo: `LIVE_LINK_PLACEHOLDER`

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
| Strike point | Drag the cue-ball diagram | Focus the diagram, then arrow keys |
| Shoot | Shoot button | Enter |
| Physics view | Physics view button | P |
| Mute | Mute button | M |
| Place the cue ball | Tap the cloth when the status asks | — |
| Restart | Restart button | — |

Sound starts only after a click, tap, or key press. The mute button stays available after that.

On a phone held upright, the long side of the table runs up the screen. Rendering drops to a lower pixel ratio and a smaller shadow map on a coarse pointer or a narrow window.

## Solo 8-ball

This is one player against the rack. There is no opponent, so a miss simply leaves you at the table.

1. Break from the head string. The table stays open even if balls drop.
2. If the 8 falls on the break, it is spotted on the foot spot, or the nearest free point toward the foot rail. A scratch on the break puts the cue ball in hand behind the head string.
3. After the break, the first solid or stripe you legally pocket becomes your group. If both groups drop on that shot, the first one into a pocket claims the group.
4. Pocket one of your balls and you shoot again.
5. Fouls: scratch, no ball hit, wrong ball first, or no rail and no pocket after contact. A foul gives ball in hand anywhere on the cloth, except the kitchen rule on the break.
6. Clear your group, then pocket the 8 without a foul to win. Pocketing the 8 early, or pocketing it and scratching, loses the rack.
7. Restart racks the balls again.

The same rules are in the Rules panel.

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

Unit tests cover energy, momentum, slide-to-roll, draw, follow, english off a rail, tunnelling, pocketing, jaw rattles, determinism, and the 8-ball rules. Playwright covers load, a shot, the physics view, and a phone-width layout. GitHub Actions runs lint, type check, unit tests, the production build, and the end-to-end tests.

## Project structure

```text
src/physics/     Cloth motion, collisions, pockets, rack, prediction
src/game/        Solo 8-ball rules
src/render/      Three.js table, generated textures, camera
src/audio/       Synthesized collision sounds
src/main.ts      Input, shot loop, overlay
tests/           Headless physics and rules tests
e2e/             Browser tests
```

Textures, ball numbers, and sounds are generated in code. There are no network assets, accounts, or analytics.

## Known limits

- Motion stays on the cloth. Balls do not jump, and masse is not modelled.
- Cushion contact is treated as happening at ball-centre height. Sidespin changes the rebound; follow and draw into a rail are only approximate.
- A free ball with english does not curve. The curve shows up when the ball meets a rail.
- Pocket mouths and jaws are simplified circles and gaps, not the exact rubber profile of a tournament table.
- Ball numbers are painted on the spheres and turn as the balls roll. After a shot a number can face away from the camera until the ball turns again.
- The physics view predicts with the same stepper, sampled along the path. It is a guide for the shot you are lining up, not a second rules engine.
- On a slow frame the game catches up in fixed steps, capped so a background tab does not jump minutes ahead.

## Backlog

Small additions that fit in a day each:

- Show the ghost-ball contact point on the aim line.
- Add a shot clock and a personal best for clearing the rack.
- Let the player choose solids or stripes when both groups drop on the open table.
- Model the cushion contact above centre, so follow and draw change a rail rebound.
- Add a second camera preset that sits behind the cue ball.
- Save the last rack in `localStorage` so a refresh does not lose the game.
- 9-ball, as a separate rules module.
- A replay of the last shot, stored as the shot inputs plus the starting state.
- A simple computer opponent that aims at the easiest legal pot.
- Alternate cloth colours, kept as a visual option rather than a physics change.
- Trick shots: a few preset layouts, such as a straight pot, a bank, and a combination, with a retry of the same setup.

## Licence

MIT. Copyright (c) 2026 Sai Harshit Thota. See [LICENSE](LICENSE).
