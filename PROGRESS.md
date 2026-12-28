# Progress

| Phase | State |
| --- | --- |
| 1 Playable foundation | Done |
| 2 Arcade gameplay | Done: 35 tricks, ankle breakers, Hype, combos, 6 Mayhem moves |
| 3 Presentation | Done: menus, creator, recorded music with vocals, crowd, announcer and boss voices, replays, stats |
| 4 Career | Done: 11 arenas, 33 crews, recruiting, progression, cups, shop, saves |
| 4b Dynasty | Done: 4 divisions, playoffs, draft, contracts, free agents, ageing, upgrades, trophy room, saves |
| 5 Multiplayer | Local and online built and tested on one machine. Not hosted, not tested between real networks |
| 6 Polish | Started: touch controls, quality levels, accessibility options. Needs real devices and real players |

## What was tested, and how
- Automated tests: physics, bank passes, possession, passing, shooting, tackles, switching, saves, tricks, Hype, every Mayhem move, match end, overtime, rewards, saves and recovery, tournaments, gestures, the online server.
- Hundreds of simulated matches: nobody stuck, no escaped balls, no endless possession, crowding under 6%.
- Headless Chrome: career from first tap to saved reward and reload, real touch events, eight drills, a two-browser online match, phone, unfolded and portrait shapes.

## What was not
- Dynasty: 30-season autopilot runs with every crew checked each season, plus one full season tapped through in headless Chrome in both phone orientations. Balance was tuned with autopilot, not people.
- No physical phone, controller or graphics card was available. Frame rate, controller feel, vibration and iOS sound are untested.
- Difficulty was tuned with bots, not people.
