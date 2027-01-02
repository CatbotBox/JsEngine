# Players who come back

In an online game a player should be the same player tomorrow, also without an account. And when the connection breaks, their character
should still be there. This page is for games with a `server` target.

## Turn it on

Add `PlayerSettings` to the resources in `jsengine.project.json`:

```json
{"type": "PlayerSettings", "path": "assets/players.asset.json"}
```

and make the file. All fields have defaults, so it can be this short:

```json
{"format": "jsengine-asset", "version": 1, "type": "PlayerSettings", "fields": {"rejoinSeconds": 30}}
```

That is all a game needs. Games without this resource let everybody join as before and keep nothing.

## Know who plays

On the server every connection has a `playerId`. It's the same each time the player comes back, also after the server has started again.

```ts
for (const connection of this.world.resources.get(NetworkServer).connections) {
    if (this.characters.has(connection.id)) continue;
    this.characters.set(connection.id, this.spawnCharacter(connection.playerId));
}
```

Use it as the key of what you save about a player. The engine doesn't send it to other players, and you shouldn't either: show a
name or a number of your own.

## When the connection breaks

You don't have to do anything. The connection stays in `connections` with the same `id` for `rejoinSeconds`, and so does the
character. Nobody steers it during that time: all its inputs are released, so it doesn't walk on by itself.

The page tries to come back by itself for about a minute. The world stands still meanwhile, and `client.state` is `Reconnecting`, so you
can show that:

```ts
if (this.world.resources.get(NetworkClient).state === NetworkClientState.Reconnecting) this.show("Connecting again...");
```

On the server `connection.isAway` says that a player is gone for the moment, and `connection.awayMs` for how long. Use them to draw
the character asleep or to keep monsters away from it.

After `rejoinSeconds` the connection leaves `connections`, as it does when somebody quits. What happens then is up to your game: save
the character and remove it, or leave it in the world. With `client.disconnect()` a player leaves at once.

To send somebody away, call `server.dismiss(connection, "You have been away for an hour.")`. Their page shows the text and doesn't come
back by itself.

## Move to another device

A player gets a code on the old device and types it on the new one:

```ts
askForMoveCode(this.world);
const {moveCode, moveCodeSecondsLeft} = playerKeyringOf(this.world);

moveCharacterHere(this.world, typedText);
```

The code looks like `K7QM-3XPA`. It works once and for 10 minutes. `playerKeyringOf(world).notice` says `CodeWrong` or `TooManyTries` when
it didn't work, and the player goes on with the character they had.

The character moves, it isn't copied. The old device is told so and can begin anew with `startAsNewPlayer(world)`. Two devices with the
same character would let two people play it, and nobody could take it back from a lost phone. The character that was on the new
device before is gone, so ask first if there is one.

A code typed on the same device changes the key there. Offer that to a player who thinks somebody else has theirs.

## What the page tells a player

When a server doesn't let somebody in, `client.closeDetail` is a sentence for the player, and `client.rejectReason` says which case it is,
for your own words or another language:

| `NetworkRejectReason` | When |
| --- | --- |
| `ServerFull` | all places are taken |
| `TooManyFromHere` | too many players from one address |
| `PlayingElsewhere` | the same player opened the game in another window. The newest window plays |
| `PlayerMoved` | the character is on another device now |
| `TooManyNewPlayers` | very many new players came from this address in the last hour |
| `Dismissed` | your game sent the player away |

## Limits

These are in `NetworkSettings`. 0 means no limit for the first three.

| Setting | Default | What it limits |
| --- | --- | --- |
| `maxConnections` | 200 | players on the server, with those who are away |
| `maxConnectionsPerAddress` | 16 | connections from one address, and characters that wait for somebody from there. A school or a café shares one |
| `maxJoining` | 256 | connections that haven't joined yet. When there are more, the oldest of them goes |
| `joinTimeoutMs` | 10000 | how long joining may take |
| `maxClientBytesPerSecond` | 262144 | bytes from one client |
| `maxClientMessagesPerSecond` | 1000 | messages from one client |

A player who steers sends about 1 KB in 70 messages each second, so a public game can go far below the last two. Leave room for a phone that
sends what has waited.

And these are in `PlayerSettings`:

| Setting | Default | What it limits |
| --- | --- | --- |
| `rejoinSeconds` | 30 | how long a character waits. 0 turns waiting off |
| `mostRejoinTries` | 12 | how often a page tries to come back, in about a minute |
| `moveCodeMinutes` | 10 | how long a move code is valid |
| `moveCodesEachPlayer` | 5 | codes for one player in 10 minutes |
| `moveTriesEachAddress` | 10 | codes tried from one address in 10 minutes |
| `moveTriesInTotal` | 1000000 | codes tried by everybody in 10 minutes; a ceiling so high that guessing stays hopeless long before it bites, while each address is still held to its own share |
| `newPlayersEachAddress` | 30 | new players from one address in an hour |
| `newPlayersInTotal` | 3000 | new players in an hour |

Players on the computer the server runs on have no address and count only in the totals. So does everybody behind a tunnel that doesn't
pass their address on in `X-Forwarded-For`. The server believes this header only from its own computer.

## Messages with a limit of their own

For things like emotes, make a kind of message. Both sides import it:

```ts
export const EMOTE = gameMessage({number: 1, name: "emote", shape: savedRecord({picture: SAVED_COUNT}), perSecond: 0.5, atOnce: 3});
```

```ts
server.receive(EMOTE, ({picture}, sender) => this.showEmote(sender.id, picture));
client.send(EMOTE, {picture: 4});
```

`send` returns `false` when it would be too often or there is no connection. What comes too often anyway is left out on the server. A
message that doesn't have its shape, or takes more than `maxBytes` (256), ends the connection. The shape checks only the form:
whether picture 4 exists and the player may use it is for your game to check. `server.send` and `server.sendToAll` go the other way.

## Keep the players when the server restarts

A `playerId` stays the same by itself. Only moved characters need more: without a place for the keys, a restarted server has forgotten the
moves, and the old device has the character again. [A world that stays](saved-worlds.md) can keep the keys too. List `PLAYER_KEYS` in its
collections, and tell the engine when the world is loaded:

```ts
export const MINE = savedWorldFormat({game: "my-mine", collections: [PLAYERS, PLAYER_KEYS]});
```

```ts
public onUpdate(): void {
    keepPlayerKeys(this.world, this.world.resources.get(SavedWorld));
}
```

Each new player adds about 170 bytes there. The server keeps a hash of the key and the id, no address and no time. You may remove the
record of a player who has never moved: they come back with the same id. Keep those with `hasMoved`, or an old device gets its character
back.

To keep the keys somewhere else, insert a `PlayerKeyPlace` with your own `PlayerKeyStore`, which has `get(tag)` and `set(tag, record)`.

## How safe it is

The key is 128 random bits in the save data of the browser. It never leaves the device. The server asks a new question each time, and only
the key has the answer. What the server keeps can't be used to join. The answer also depends on the address of the server, so a stranger's
server learns nothing that works on yours.

What remains possible:

- Somebody who uses the player's unlocked device, or a harmful browser extension, can play the character and move it away.
- A player who tells somebody their move code gives the character away. Write next to it that nobody from the game asks for it.
- A player who deletes the data of the browser, or plays in a private window, loses the character. Browsers also delete data by
  themselves: Safari does when the game wasn't opened for about seven days, unless it is on the home screen. Offer the move code early.
- Without `https`, somebody in the same network can read and change everything. A key that was first used there could be stolen.
- Games on the same site share its storage. Serve only games you trust from one address.
- Many computers together can fill a server or use up the limits for new players and codes.

Other websites can open connections to your server from a visitor's browser. They can't act as that player, because the key stays with your
page. If only your own page may connect, start the server with its address:

```sh
JSENGINE_ALLOWED_ORIGINS=https://games.example.com bun run jsengine run --target server --project my-game
```

A games site that starts the server for you tells it which pages belong to the site in the `allowedOrigins` of the start message (the site passes its own origins, like `https://games.example.com`). The server then takes only those pages, and `JSENGINE_ALLOWED_ORIGINS` adds any others the author wants.
