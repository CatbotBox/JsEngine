# Serve games to friends

`jsengine serve --prod` serves finished games from your computer. Your friends open a link and play in their browser. Marble,
Swarm and Tanks also have online scores there: one list per level or difficulty, shared by everybody who plays on your server. In
Swarm and Tanks your friends can play together as well.

## Start the server

```sh
bun run jsengine serve --prod
```

This builds the games and serves them at `http://localhost:8080/`. Marble, for example, is at `http://localhost:8080/marble/`.

- `--no-build` serves what the last build made.
- `--port 9000`, or `PORT=9000` in front of the command, moves the server to another port.
- `--lan` opens it to the other devices in your network. Without it only your computer can reach the server.

The server sends its files compressed, and browsers keep them. A second visit downloads only what has changed since the first.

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
with.

- Use an `https` address. Browsers allow WebGPU only there. Over plain `http` the games run without it and look simpler.
- Run the tunnel on the same computer as the server, and leave out `--lan`.
- Whoever has the address can play. Stop the tunnel when you don't want that any more.
- The server gives matches only to its own pages. It compares the address of the page with the `Host` header, which these three
  tunnels leave alone. If yours changes the header, name the address your friends open with `--public-address https://games.example`
  or in the variable `JSENGINE_PUBLIC_ADDRESS`. A tunnel that sends it as `X-Forwarded-Host` works too, as long as no address is
  named. Otherwise the games and the scores work, and QUICK PLAY can't join a match.

## Serve the editor

```sh
bun run jsengine serve --prod --only-editor --port 8094 --public-address https://editor.example
```

This serves the editor at `/app/` and nothing else: no games, no scores and no matches. Visitors can open projects that strangers
made, so give the editor an address of its own, apart from your games. The pages of your games can link to it like to any other
site.

The server sends a content security policy with everything in the editor's folder. It limits a project's code to that folder. The
policy names the `Host` header's address, or the one of `--public-address`; it ignores `X-Forwarded-Host`.

A production build also writes the policy to `_headers` for hosts of plain files that read it, such as Cloudflare Pages. Set
`JSENGINE_PUBLIC_ADDRESS` when you build for one. Without it the policy allows the whole site and not only the editor's folder. On a
host that sends no policy, the editor runs no games at all and says so on its start screen.

## Play together

QUICK PLAY is in the co-op menu of Swarm and Tanks. It puts a player into a match that has room, or starts a new one if there is
none; in Tanks the player picks co-op or versus first. The first player's difficulty applies to everybody who joins.

To play with a certain friend, start a match and send them the link from its pause menu: COPY INVITE LINK copies it, and it is
written there too. Other players can still get into that match through QUICK PLAY, until it has its four players.

Every match is a process on your computer. With four players, one of Swarm takes about 140 MB of memory and a seventh of a
processor core, one of Tanks about 120 MB. It ends a minute after the last player has left, and all of them end with the server.
Eight full matches and the server need about 750 MB and one core. If the server is a systemd service with a memory limit, set
`OOMPolicy=continue` in it. With the default, systemd stops the whole server when one match is killed for its memory.

When you build a game again, matches that are under way go on with the old version. Pages that are still open have to be reloaded
before they can join a new match. A page from before the build never gets files of the new one: if it needs a file that has changed,
it asks the player to reload.

## Online scores

After a score that counts, the game offers to enter a name, and sends the score when there is one. The lists are under ONLINE, in
the records of Marble and Tanks and in Swarm's high scores. Each shows the best ten and, below them, the player's own place.

A match that two or more people finish together goes on a list for teams, with the names of those who are there at the end. Each
team has one row with its best score. Co-op games on a local network, without QUICK PLAY, keep their scores on the device.

- The name is all there is to an account. "Mia" and "mia" are the same player, and whoever enters the name plays under it.
- A single player's score comes from their browser, and the server can't tell whether it was really played. The scores of teams come
  from the match on your computer.
- The server keeps the name and the score with its details, such as the wave or the gems. It keeps no dates and no addresses.
- When the server can't be reached, the game goes on. It sends the best score later.

The scores are in `.jsengine/online/scores.sqlite` in the engine's folder, and a new build leaves them alone.
`--online-data <folder>` keeps them somewhere else. `--no-online` serves the games without online scores and without matches.

### Look after the lists

These commands also work while the server runs:

```sh
bun run jsengine scores list marble
bun run jsengine scores remove "Old Tom"
bun run jsengine scores remove "Mia, Tom"
bun run jsengine scores clear marble/level/first-roll
```

`remove` deletes a player and the teams they were in from every list, or from one if you add it, such as `marble/level/first-roll`.
With several names it deletes that team only. `clear` empties a list. Do that after you change a level, because the old times were
made on the old level.

### Limits

The best 200 rows of a list are kept. Eight matches can run at the same time, all games together, with up to four players in each.

| | From one address | In total |
| --- | --- | --- |
| Scores | 60 a minute | 600 a minute |
| New names | 8 an hour | 100 an hour |
| New matches | 4 in ten minutes | 40 in ten minutes |
| Requests for matches | 30 a minute | 600 a minute |
| Places in matches | 8 | 32 |

Tunnels tell the server who is behind them with the `X-Forwarded-For` header. Plain TCP tunnels don't, and only the totals apply to
their players. The server ends a match that hangs or takes more than 320 MB. After three crashes in five minutes a game starts no
matches for the next five.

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

### Teams

A group with `"players": "Team"` holds the runs of matches, and no page can send a score to it. The game reports the score once, in
the tick in which the run ends. The call does something only on the server of a match, and the names are added there:

```ts
import {reportTeamScore} from "@jsengine/engine/leaderboards";

reportTeamScore(world, {group: "coop", board: "easy"}, score, {wave});
```

On the players' pages, `refresh` that board when the run is over and show `teamResultOf(world, board).lineText`.

## Quick play in your own game

Quick play works in a game that has a `server` target and the engine's co-op menu. Put a button into the menu's prefab and save it
with `"enabled": false`; the menu shows it on a site that has matches:

```json
"UiText": {"text": "QUICK PLAY"},
"UiButton": {},
"CoopMenuButton": {"action": "QuickPlay"}
```

A game with several modes has a button for each, with the mode as `hostedMode`, like
[Tanks](../../demo/tanks/prefabs/coopMenu.prefab.json). Players only meet others who asked for the same mode.

`InvitePrompt` from `@jsengine/engine/coop` is for the pause menu. Its `shownIn(world, texts)` returns the link of the match and
what to write on the button that copies it, or nothing outside a match. `copy(world)` copies the link.
[Swarm's pause menu](../../demo/swarm/scripts/ui/pause/pauseInvite.ts) shows how it fits together.

The site drops a player whose page sends a message above 64 KiB, or more than 256 KiB or 1000 messages in a second. Swarm and Tanks
send about 2 KB in 60 messages.

## Serve your own game

Build it and leave out the build of the others:

```sh
bun run jsengine build --target web --prod --project ../my-game
bun run jsengine serve --prod --no-build
```

### Keep secrets out of the project

Everybody who opens your game can download its scenes, prefabs, data assets and pictures, also the ones no page ever shows. A game server
that the site starts for a match reads the same files from the same public folder, so a file "only for the server" isn't one. Don't put
passwords, keys, answers or hidden places into them.

There is one exception. The tiles of a map with the component `NetworkTileMap` are left out of the public files, and only the server gets
them, in a folder beside its script. The rest of that scene is public, such as the objects that stand on the map. In a desktop app that
can host the game, the server's files are in the app, where its owner can read them.

What a player may not know has to be made by the server while it runs, or come from a place outside the project, such as a
[saved world](saved-worlds.md) or an environment variable. Your scripts are public too. Send a player only what they may see.
