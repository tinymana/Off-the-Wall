# OFF THE WALL

5v5 arcade indoor soccer in the browser. Four walls, no referee. A Tiny Mana Studios game.

TypeScript, Three.js (WebGL2), a custom deterministic simulation, and an optional Node server for online play. Everything except online works as static files.

## Run it

Needs Node 20 or newer.

```
npm install
npm run dev        # http://localhost:5173, also reachable from a phone on the same Wi-Fi
npm run build      # type-check and build to dist/
npm run test       # 75+ automated tests, including the online server over real sockets
```

Extras:

```
npm run server     # online server on port 8787
npm run sim        # AI v AI matches with balance numbers, e.g. npm run sim -- 20 lockdown vice 2
npm run dynasty    # autopilot dynasties over many seasons, for balance
npm run novice     # a clumsy simulated human against early career crews
npm run characters # rebuild the character models (Python: numpy scikit-image fast-simplification)
```

`/lab.html` is the animation lab: slow motion, frame stepping, skeletons and ball contact markers.

Quick links while developing: `/?match=vice&arena=neon&d=2` starts a match against a crew, `&ai` lets the AI play both sides.

## Where things are

| Folder | What |
| --- | --- |
| `src/config` | **All balance numbers**: physics, movement, tricks, Hype, Mayhem, economy, crews, arenas |
| `src/sim` | The match itself. No graphics, no browser. Shared by the game, the tests and the server |
| `src/render` | Toon shaders, characters, animation, arenas, effects, camera |
| `src/career` | Roster generation, career rules, Dynasty, saves |
| `src/game` | Match runner, replays, training drills |
| `src/ui`, `src/input`, `src/audio` | Menus and HUD, controls, sound (recordings live in `public/audio`) |
| `src/net`, `server` | Online client and server |
| `public/art` | Supplied OFF THE WALL key art and logo |

More: [GAME_DESIGN](GAME_DESIGN.md), [CONTROLS](CONTROLS.md), [ANIMATION_GUIDE](ANIMATION_GUIDE.md), [ASSET_MANIFEST](ASSET_MANIFEST.md), [MULTIPLAYER](MULTIPLAYER.md), [DEPLOYMENT](DEPLOYMENT.md), [PROGRESS](PROGRESS.md), [KNOWN_ISSUES](KNOWN_ISSUES.md).
