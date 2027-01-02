# A world that is always there

A match ends when the last player leaves. A lasting world doesn't: there is one for each game, it goes on when nobody is in it, and
everybody who opens the page walks into the same one. `demo/underworks` is such a game.

## Turn it on

Add `lastingWorld` to the server target in `jsengine.project.json`:

```json
"targets": {"web": {}, "server": {"lastingWorld": {"maxPlayers": 200}}}
```

`maxPlayers` can be 1 to 2000. For more than 200, raise `maxConnections` in `NetworkSettings` as well. Build and serve the site as you do for [matches](serve-to-friends.md):

```sh
bun run jsengine build --target web --prod --project my-game
bun run jsengine serve --prod --no-build
```

The site starts the world and the page finds it. Players need no address. A game with a lasting world has no matches besides.

What the world keeps is up to your game; [A world that stays](saved-worlds.md) shows how to say it, and
[Players who come back](players-who-return.md) how to know a player again. The site gives each world a folder,
`.jsengine/online/worlds/<game>/`, or one in the folder of `--online-data`.

To try it on your own computer, for example with the MMO demo, this is enough. Then open `http://localhost:8080/underworks/` in two windows:

```sh
bun run jsengine build --target web --prod --project demo/underworks && bun run jsengine serve --prod --no-build
```

Ctrl+C saves the world and ends the site. To begin with a new world, delete `.jsengine/online/worlds/underworks` afterwards.

## Show what happens

The page joins by itself, and again after the connection was lost: first after half a second, then less and less often, and every eight
seconds at last. Your game only shows it. `WorldJoining` says how it stands:

```ts
import {WorldJoining, WorldJoinState} from "@jsengine/engine/lastingWorlds";

const {state} = this.world.resources.get(WorldJoining);
if (state === WorldJoinState.Lost) show("Connection lost. Trying again...");
```

| `WorldJoinState` | When |
| --- | --- |
| `Joining` | the page looks for the world |
| `Joined` | the player is in |
| `Lost` | the connection is gone, or the world is starting |
| `Full` | `maxPlayers` are in, or the server takes nobody else from there right now |
| `Outdated` | the game was updated after the page was opened |
| `Refused` | the server sent the player away, or your game disconnected. The page doesn't try again |
| `PlayingAlone` | this site has no world for the game, such as a plain web host |

`isPlayingAlone(world)` is true in the last case. Start a game for one player then, and not while the page is still looking. If your game
has a [map over the network](tile-maps.md#play-on-one-map-over-the-network), its page has no tiles there: say so instead of showing an empty
screen, as the MMO demo does. In the terminal, in a desktop build and in the editor the tiles are there, and walking alone works.

To join a server somewhere else, open the page with `?join=ws://localhost:7777`.

## Look after it

These commands ask the site that runs on the same computer. Nobody can reach them from outside: the site listens for them on this
computer only, and wants a key that lies in its data folder.

```sh
bun run jsengine online
```

```
underworks: running 3 h 12 min, 42 of 200 players, 60 ticks/s of 2.1 ms, longest 9.4 ms, saved 0.6 s ago, 97 MB
```

The command fails when a world doesn't run, isn't being saved or is overloaded, so a script can watch it. `--json` has all numbers.
A world is overloaded when it runs at less than nine tenths of its speed, or computes more than nine tenths of the time, for about six
seconds. The log says that too, once a minute.

When a world crashes, the site starts it again after 1 second, then 2, 4 and so on up to a minute. After a minute without a crash it
begins at 1 second again. A world that hangs for ten seconds or takes more than 1 GB counts as crashed.

## Update the game

```sh
bun run jsengine online restart underworks --in 30
```

This tells the players that the game restarts in 30 seconds, waits, saves the world and starts the files that are now on the disk.
`client.restartInMsOrNone` is the time that is left, so the page can show it. Afterwards the pages join again. A page that was opened
before the update reloads, once for each version, and the game in it starts without a click. Where the browser lets a page remember
nothing, it doesn't reload, and the player has to.

To update the engine as well, stop the world first and restart the server at the end:

```sh
bun run jsengine online stop --in 30
# copy the new files
# restart the server, for example with systemctl restart
```

`stop` leaves the world stopped until the site starts again. The pages wait for it.

A build never touches the saved worlds, but a copy can. Leave their folder out when you copy a build over the old one:

```sh
rsync -a --delete --exclude .jsengine build-folder/ server:game/
```

The site doesn't start a world whose folder lies in the built site. If somebody deletes the folder while the world runs, the world writes
it again with the next change, without its old backups. If the world is stopped at that moment, it is lost.

## Who can connect

Only pages of the site itself get into its worlds. The site compares the address of the page with its own, or with the one of
`--public-address`. The world listens on a port of its own that other computers can't reach, and it refuses every connection that comes from
a web page. Nobody gets around the site that way.

`JSENGINE_ALLOWED_ORIGINS` is for a server you start by yourself with `jsengine run --target server`. A site doesn't need it, and its worlds
ignore it.

## Stop the server

`SIGTERM` and Ctrl+C save every world and end the site within about seven seconds. In a systemd service, keep `TimeoutStopSec` above
that; the default of 90 seconds is enough.

The same rule holds for every program that makes a world with `nodePlatform()`: the first `SIGTERM` stops the world, gives what was asked
for with `holdQuitUntil` up to six seconds, and ends the program. A program that listens for `SIGTERM` itself decides on its own when it ends.
