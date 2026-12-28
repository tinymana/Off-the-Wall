# Multiplayer

## Local
Up to four people: controllers, one keyboard, one touch screen. Same side or against each other, free switching or locked to one athlete.

## Online
`npm run server` starts an authoritative Node server. It runs the same `src/sim` code as the game, decides everything, and keeps running if the host leaves.

- Rooms with four-letter codes, quick match, ranked 1v1 with evened-out squads, monthly rankings
- Up to five people a side; AI plays every empty spot and takes over from anyone gone for 30 seconds
- A dropped player rejoins automatically in the same seat
- Your own running is predicted and corrected against the server; everyone else is interpolated about 100 ms behind
- Snapshots 30 times a second, inputs 60 times a second

The client never shows a connection or an opponent that is not real. With no server set, everything else works.

### Settings
| Variable | Default | |
| --- | --- | --- |
| `PORT` | 8787 | |
| `ALLOWED_ORIGINS` | any | Comma-separated site addresses allowed to connect |
| `DATA_DIR` | `server/data` | Where season rankings are stored |

`GET /health` reports status. Players are identified by a random token kept in their browser; others only see a hash of it. Rankings are therefore per browser, not per account.
