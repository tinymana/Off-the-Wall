# Game design

## Pillars
Responsive control, a ball that behaves, walls as a teammate, and tricks that beat somebody.

## The match
Goalkeeper plus four per side, two three-minute halves, running clock, golden goal. No offside, throw-ins or corners: the ball never leaves the court. Other formats are `Rules` objects in `src/ui/ui.ts` (`MODES`).

## Ball
Fixed 60 Hz step with 5 substeps. Gravity, drag, Magnus curve, floor grip and spin, posts, nets. Wall bounce is a constant (84% back, 98% along) so bank shots can be learned; `bankPoint()` solves the exact spot for a rebound pass, and the tests hold it to under half a metre.

Dribbling is a chain of separate touches. Each one launches the ball so it meets the player's next stride. Sprinting stretches the gaps (0.44 s against 0.15 s in close control), which is what makes sprinting stealable.

## Tricks
35 moves in `src/config/tricks.ts`. Every one has ball touches with timing, a window that beats defenders, a window where it can be countered, risk, power, exit angle, style value and requirements.

A duel is decided by the situation, not dice: trick difficulty and Freestyle, against the defender's awareness, balance, closing speed, distance, whether they lunged, and whether they are jockeying. **Jockeying closes the legs**, so nutmegs are blocked. Repeating a trick makes it easier to read and halves its points.

Full points need a beaten defender. Otherwise 20 to 35%.

## Hype
Unique actions raise the multiplier to x10. Combos bank in full when they end in a goal or time out, half when the ball is lost. Levels at 28%, 62% and 100%: HEATED (acceleration), ON FIRE (ball trail, stronger auto tricks), MAYHEM.

## Mayhem
Six attacks in `src/config/mayhem.ts`. Never automatic for a human team. Hitting SHOOT as the ring closes on each touch raises shot quality. The defending side can counter with one timed press as the shot arrives. Worth two goals, one in competitive rules. A miss still spends the meter.

## Keepers
They read only the ball's current position and velocity, never spin, aim or intent. That is why curved and deflected shots beat them. Reaction time, positioning error, screening bodies, dive speed and hand reach are all physical.

## AI
Roles are assigned six times a second: press, double, cover, mark, anchor, outlet, support, runner, chase. Difficulty changes reaction time, decision speed, error and willingness. It never touches physics or your shots.

## Career
11 arenas, 33 crews, 165 rivals. Reputation opens cities, beating both local crews opens the boss, beating a crew opens its players. Boss players also want a rematch, a Freestyle Battle win, a trophy or a career milestone. 12-match seasons, four cups, sponsors, gear, court upgrades, morale and chemistry. A created keeper plays the whole career in goal and times their own dives.

Current balance, AI against AI over full matches: 4 to 9 goals, 16 to 26 shots (more at the very top level), about 70% pass completion.
