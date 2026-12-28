# Serve games to friends

`jsengine serve --prod` serves finished games from your computer. Your friends open a link and play in their browser. Marble,
Swarm and Tanks also have online scores there: one list per level or difficulty, shared by everybody who plays on your server.

## Start the server

```sh
bun run jsengine serve --prod
```

This builds the games and serves them at `http://localhost:8080/`. Marble, for example, is at `http://localhost:8080/marble/`.

- `--no-build` serves what the last build made.
- `PORT=9000` in front of the command moves the server to another port.
- `--lan` opens it to the other devices in your network. Without it only your computer can reach the server.

Stop a running server before you start another one on the same port. Linux allows both, and each request then goes to one of the
two. After an update of the engine, restart the server as well.

## Let friends in from elsewhere

A tunnel gives your server an address on the internet. Any tunnel works that passes HTTP and WebSockets on to a port of your
computer. Start one of these next to the server:

```sh
cloudflared tunnel --url http://localhost:8080
ngrok http 8080
tailscale funnel 8080
```

Send your friends the address it prints. The games need no setting for it: a page finds the server under the address it was opened
with, also when the tunnel changes the `Host` header on the way.

- Use an `https` address. Browsers allow WebGPU only there. Over plain `http` the games run without it and look simpler.
- Run the tunnel on the same computer as the server, and leave out `--lan`.
- Whoever has the address can play. Stop the tunnel when you don't want that any more.

## Online scores

After a score that counts, the game offers to enter a name, and sends the score when there is one. The lists are under ONLINE, in
the records of Marble and Tanks and in Swarm's high scores. Each shows the best ten and, below them, the player's own place.
Co-op scores stay on the device.

- The name is all there is to an account. "Mia" and "mia" are the same player, and whoever enters the name plays under it.
- A score comes from the player's browser, and the server can't tell whether it was really played.
- The server keeps the name and the score with its details, such as the wave or the gems. It keeps no dates and no addresses.
- When the server can't be reached, the game goes on. It sends the best score later.

The scores are in `.jsengine/online/scores.sqlite` in the engine's folder, and a new build leaves them alone.
`--online-data <folder>` keeps them somewhere else. `--no-online` serves the games without online scores.

### Look after the lists

These commands also work while the server runs:

```sh
bun run jsengine scores list marble
bun run jsengine scores remove "Old Tom"
bun run jsengine scores clear marble/level/first-roll
```

`remove` deletes a player from every list, or from one if you add it, such as `marble/level/first-roll`. `clear` empties a list. Do
that after you change a level, because the old times were made on the old level.

### Limits

The best 200 players of a list are kept. From one address the server takes 60 scores a minute and 8 new names an hour. Tunnels
tell the server who is behind them with the `X-Forwarded-For` header. Plain TCP tunnels don't, so all their players share one limit
of 600 scores a minute and 100 new names an hour.

## Online scores in your own game

List the boards in a data asset of the type `LeaderboardSettings`, and name it under `resources` in `jsengine.project.json`:

```json
{
  "format": "jsengine-asset",
  "version": 1,
  "type": "LeaderboardSettings",
  "fields": {
    "groups": [
      {
        "id": "solo",
        "best": "Highest",
        "min": 1,
        "max": 1000000,
        "details": [{"id": "wave", "max": 1000}],
        "boards": ["easy", "hard"]
      }
    ]
  }
}
```

`best` says whether the highest or the lowest score wins. Scores are whole numbers from `min` to `max`. `details` are more whole
numbers that a list can show.

Send a score at the end of a run. When the player opens a list, load it with `refresh`; the rows are there once the server has
answered:

```ts
import {leaderboardsOf, shownLeaderboardOf} from "@jsengine/engine/leaderboards";

const board = {group: "solo", board: "easy"};
leaderboardsOf(world).submit(board, score, {wave});
leaderboardsOf(world).refresh(board);
const {rows, statusText} = shownLeaderboardOf(world, board);
```

`leaderboardsOf(world).offered` is false when the server keeps no scores for the game, for example on a plain web host. Hide the
buttons for the list then. `openNameMenu` from `@jsengine/engine/leaderboards/menu` asks for the name with a prefab of your game;
[Marble's](../../demo/marble/prefabs/nameMenu.prefab.json) shows what goes into it.

To serve your game, build it and leave out the build of the others:

```sh
bun run jsengine build --target web --prod --project ../my-game
bun run jsengine serve --prod --no-build
```
