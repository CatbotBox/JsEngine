import {describe, expect, test} from "../testing/harness";
import {Key} from "../input/key";
import {MemorySaveDataStore} from "../saveData/memorySaveDataStore";
import {SAVED_COUNT, savedRecord} from "../saveData/savedShapes";
import {gameMessage} from "../network/gameMessageKinds";
import {ActionInput, ACTION_HELD} from "../network/actionInput";
import {NetworkClientState} from "../network/networkClient";
import {NetworkCloseReason} from "../network/networkCloseReason";
import {NetworkLink, NetworkLinkState} from "../network/networkLink";
import {NetworkMessageCodec} from "../network/networkMessageCodec";
import {NETWORK_PROTOCOL_VERSION, NetworkMessageKind, NetworkRejectReason} from "../network/networkMessages";
import type {NetworkMessage} from "../network/networkMessages";
import type {NetworkServerConnection} from "../network/networkServer";
import type {AdmittedPlayer} from "../network/serverIdentity";
import type {NetworkTransportConnection} from "../network/networkTransport";
import {inputCommandLayoutOf} from "../network/inputCommandLayout";
import {ownedGhostsIn, pilotInputMap} from "../testing/inputCommandRig";
import {capturedConsole} from "../testing/consoleCapture";
import {pressKey} from "../testing/keyPresses";
import {PlayerRig} from "../testing/playerRig";
import type {RigPlayer} from "../testing/playerRig";
import {RIG_TICKS_PER_SECOND} from "../testing/replicationRig";
import {replicationRegistry} from "../testing/replicationComponents";
import {probeLayout} from "../testing/snapshotProbe";
import {LocalPosition} from "../translation/localPosition";
import {askForMoveCode, moveCharacterHere, PlayerNotice, startAsNewPlayer} from "./playerKeyring";
import {PlayerDoorSystem} from "./playerSystems";
import {bytesOfHex, hexOf, playerCredentialFor, playerProofOf, randomBytes} from "./playerCredential";
import type {PlayerCredential} from "./playerCredential";
import {MemoryPlayerKeyStore} from "./playerKeyStore";
import {PlayerSettings} from "./playerSettings";
import {ServerPlayers} from "./serverPlayers";

const JOIN_TICKS = 40;
const SECOND = RIG_TICKS_PER_SECOND;
const PLAYER_ID = /^[0-9a-hjkmnp-tv-z]{26}$/;
const MOVE_CODE = /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;
const HOME = "203.0.113.7";
const ELSEWHERE = "198.51.100.1";
const EVIL_URL = "memory://localhost:666";
const CHEER = gameMessage({number: 3, name: "cheer", shape: savedRecord({loudness: SAVED_COUNT}), perSecond: 1, atOnce: 2});

function connectionsOf(rig: PlayerRig): readonly NetworkServerConnection[] {
    return rig.server.server.connections;
}

function keyOf(player: RigPlayer): string {
    return (JSON.parse(player.browser.texts.get("playerKey")!) as {data: {key: string}}).data.key;
}

function shipX(player: RigPlayer): number | undefined {
    const ship = ownedGhostsIn(player.world).find(({ownerId}) => ownerId === player.client.connectionId);
    return ship === undefined ? undefined : player.world.entityManager.getComponent<LocalPosition>(ship.entity, LocalPosition)!.x;
}

async function joined(rig: PlayerRig, options?: Parameters<PlayerRig["player"]>[0]): Promise<RigPlayer> {
    const player = await rig.player(options);
    await rig.run(JOIN_TICKS);
    expect([player.client.state, player.client.closeDetail]).toEqual([NetworkClientState.Connected, ""]);
    return player;
}

class Intruder {
    public readonly heard: NetworkMessage[] = [];
    public readonly link: NetworkLink;
    private readonly codec = new NetworkMessageCodec();

    public constructor(private readonly rig: PlayerRig, address?: string) {
        this.link = new NetworkLink(rig.network.now);
        this.link.connect(address === undefined ? rig.network.clientTransport : rig.network.clientTransportFrom(address), rig.server.url);
    }

    public async sends(...messages: readonly NetworkMessage[]): Promise<this> {
        await this.rig.run(1);
        for (const message of messages) if (this.link.state === NetworkLinkState.Open) this.link.send(this.codec.encode(message));
        await this.listens(3);
        return this;
    }

    public async listens(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            await this.rig.run(1);
            this.link.update();
            for (let payload = this.link.receive(); payload !== undefined; payload = this.link.receive()) this.heard.push(this.codec.decode(payload));
        }
    }

    public get refusal(): NetworkRejectReason | undefined {
        const reject = this.heard.find(message => message.kind === NetworkMessageKind.Reject);
        return reject?.kind === NetworkMessageKind.Reject ? reject.reason : undefined;
    }

    public get nonce(): Uint8Array {
        const challenge = this.heard.find(message => message.kind === NetworkMessageKind.PlayerChallenge);
        return challenge?.kind === NetworkMessageKind.PlayerChallenge ? challenge.nonce : new Uint8Array(0);
    }

    public get wasWelcomed(): boolean {
        return this.heard.some(message => message.kind === NetworkMessageKind.Welcome);
    }
}

function hello(playerTagOrNone?: Uint8Array): NetworkMessage {
    return {kind: NetworkMessageKind.Hello, protocolVersion: NETWORK_PROTOCOL_VERSION, replicationHash: probeLayout().hash, inputCommandHash: inputCommandLayoutOf(replicationRegistry(), pilotInputMap()).hash, playerTagOrNone};
}

describe("a player", () => {
    test("is the same one tomorrow in the same browser, and another one in another browser", async () => {
        const rig = new PlayerRig(settings => settings.rejoinSeconds = 0), first = await joined(rig);
        const {playerId} = connectionsOf(rig)[0];
        expect(PLAYER_ID.test(playerId)).toBe(true);
        first.client.disconnect();
        await rig.run(JOIN_TICKS);
        expect(connectionsOf(rig).length).toBe(0);
        await joined(rig, {browser: first.browser});
        await joined(rig);
        expect(connectionsOf(rig).map(connection => connection.playerId === playerId)).toEqual([true, false]);
        expect(connectionsOf(rig)[0].id).toBe(2);
    });

    test("never shows its key: not on the wire, in the address, in what the server keeps, in the log or to other players", async () => {
        const rig = new PlayerRig();
        let player!: RigPlayer, other!: RigPlayer;
        const {logs, warnings, errors} = await capturedConsole(async () => {
            player = await joined(rig);
            other = await joined(rig);
            player.transport.cut();
            await rig.run(JOIN_TICKS);
        });
        const key = keyOf(player), {secret} = playerCredentialFor(bytesOfHex(key), rig.server.url), {playerId} = connectionsOf(rig)[0];
        const seen = [...player.transport.sent.map(hexOf), ...player.transport.urls, JSON.stringify([...rig.keys.records]), ...logs, ...warnings, ...errors, player.client.closeDetail].join("\n");
        expect(key.length).toBe(32);
        for (const hidden of [key, hexOf(secret)]) expect(seen.includes(hidden)).toBe(false);
        const received = other.client.receivedPayloadBytes;
        expect(received).toBeGreaterThan(0);
        expect(JSON.stringify([...other.world.entities()]).includes(playerId)).toBe(false);
    });

    test("needs nothing and leaves nothing behind in a game without PlayerSettings", async () => {
        const rig = new PlayerRig(), {server, world} = rig.server;
        world.removeSystem(PlayerDoorSystem);
        server.identity = undefined;
        const intruder = await new Intruder(rig).sends(hello());
        expect(intruder.wasWelcomed).toBe(true);
        expect([connectionsOf(rig)[0].playerId, rig.keys.records.size]).toEqual(["", 0]);
        intruder.link.close();
        await rig.run(JOIN_TICKS);
        expect(connectionsOf(rig).length).toBe(0);
    });
});

describe("a lost connection", () => {
    test("keeps the character, and the same player gets it back with its ghosts and inputs", async () => {
        const rig = new PlayerRig(), player = await joined(rig);
        const [before] = connectionsOf(rig), {id, entity} = before, events: string[] = [];
        pressKey(player.world, Key.D);
        await rig.run(SECOND);
        const travelled = shipX(player)!;
        expect(travelled).toBeGreaterThan(5);
        player.transport.cut();
        await rig.run(3);
        const [away] = connectionsOf(rig), ship = ownedGhostsIn(rig.server.world)[0].entity;
        events.push(player.client.state);
        expect(away.isAway).toBe(true);
        expect(rig.server.world.entityManager.getComponent<ActionInput>(ship, ActionInput)!.held.includes(ACTION_HELD)).toBe(false);
        await rig.run(JOIN_TICKS * 2);
        const [after] = connectionsOf(rig);
        expect([events[0], player.client.state, after.id, after.entity, after.isAway, after.rejoins]).toEqual([NetworkClientState.Reconnecting, NetworkClientState.Connected, id, entity, false, 1]);
        const back = shipX(player)!;
        await rig.run(SECOND);
        expect(shipX(player)!).toBeGreaterThan(back + 5);
        expect(ownedGhostsIn(rig.server.world).length).toBe(1);
        expect(ownedGhostsIn(player.world).length).toBe(1);
    });

    test("ends the visit after the time the game gives, and the player comes back as the same one later", async () => {
        const rig = new PlayerRig(settings => {
            settings.rejoinSeconds = 2;
            settings.mostRejoinTries = 0;
        });
        const player = await joined(rig), [{playerId, entity}] = connectionsOf(rig);
        player.transport.cut();
        await rig.run(SECOND);
        expect(player.client.state).toBe(NetworkClientState.Disconnected);
        expect(connectionsOf(rig).length).toBe(1);
        await rig.run(SECOND * 2);
        expect([connectionsOf(rig).length, rig.server.world.entityManager.exists(entity)]).toEqual([0, false]);
        player.client.reconnect();
        await rig.run(JOIN_TICKS);
        expect(connectionsOf(rig)[0].playerId).toBe(playerId);
    });

    test("is not held when the player leaves on purpose or the game sends them away", async () => {
        const rig = new PlayerRig(), leaving = await joined(rig);
        leaving.client.disconnect();
        await rig.run(5);
        expect(connectionsOf(rig).length).toBe(0);
        const dismissed = await joined(rig);
        rig.server.server.dismiss(connectionsOf(rig)[0], "You were away for an hour.");
        await rig.run(JOIN_TICKS);
        expect([connectionsOf(rig).length, dismissed.client.state, dismissed.client.rejectReason, dismissed.client.closeDetail]).toEqual([0, NetworkClientState.Disconnected, NetworkRejectReason.Dismissed, "You were away for an hour."]);
    });

    test("that nobody noticed ends by the timeout on both sides, and the player returns", async () => {
        const rig = new PlayerRig(), player = await joined(rig);
        rig.network.disconnectSilently();
        await rig.run(SECOND * 13);
        expect([player.client.state, connectionsOf(rig).length, connectionsOf(rig)[0].isAway, connectionsOf(rig)[0].rejoins]).toEqual([NetworkClientState.Connected, 1, false, 1]);
    });

    test("does not let anybody else into the character that waits", async () => {
        const rig = new PlayerRig(settings => settings.mostRejoinTries = 0), player = await joined(rig), [{playerId}] = connectionsOf(rig);
        const {tag} = playerCredentialFor(bytesOfHex(keyOf(player)), rig.server.url);
        player.transport.cut();
        await rig.run(3);
        const intruder = await new Intruder(rig).sends(hello(tag));
        await intruder.sends({kind: NetworkMessageKind.PlayerProof, proof: randomBytes(32), verifierOrNone: undefined, moveCode: ""});
        expect([intruder.refusal, intruder.wasWelcomed]).toEqual([NetworkRejectReason.PlayerNotProven, false]);
        expect([connectionsOf(rig).length, connectionsOf(rig)[0].playerId, connectionsOf(rig)[0].isAway]).toEqual([1, playerId, true]);
    });
});

describe("the same key twice", () => {
    test("plays one character: the newest window has it, and the older one is told and stays out", async () => {
        const rig = new PlayerRig(), older = await joined(rig), [{id, playerId}] = connectionsOf(rig);
        const newer = await joined(rig, {browser: older.browser});
        await rig.run(SECOND * 5);
        expect(connectionsOf(rig).map(connection => [connection.id, connection.playerId])).toEqual([[id, playerId]]);
        expect([newer.client.state, older.client.state, older.client.rejectReason]).toEqual([NetworkClientState.Connected, NetworkClientState.Disconnected, NetworkRejectReason.PlayingElsewhere]);
        expect(ownedGhostsIn(rig.server.world).length).toBe(1);
        older.client.reconnect();
        await rig.run(JOIN_TICKS);
        expect([older.client.state, newer.client.rejectReason]).toEqual([NetworkClientState.Connected, NetworkRejectReason.PlayingElsewhere]);
    });

    test("is made only once when two windows open the game for the first time together", async () => {
        const rig = new PlayerRig(settings => settings.rejoinSeconds = 0), browser = new MemorySaveDataStore();
        let isHeld = false;
        browser.hold = async () => isHeld ? false : isHeld = true;
        const both = [await rig.player({browser}), await rig.player({browser})];
        for (let i = 0; i < 40; i++) {
            await rig.run(5);
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        expect(both.map(({client}) => client.state).sort()).toEqual([NetworkClientState.Connected, NetworkClientState.Disconnected]);
        expect(connectionsOf(rig).length).toBe(1);
    });
});

describe("a crowd of new players", () => {
    test("is not kept on the server, and a newcomer from elsewhere still joins when a flood has filled the total", async () => {
        const rig = new PlayerRig(settings => {
            settings.rejoinSeconds = 0;
            settings.newPlayersEachAddress = 1000;
            settings.newPlayersInTotal = 3;
        });
        for (let i = 0; i < 3; i++) {
            const flood = await joined(rig, {address: HOME});
            flood.client.disconnect();
            await rig.run(3);
        }
        expect(rig.keys.records.size).toBe(0);
        const elsewhere = await joined(rig, {address: ELSEWHERE});
        expect(elsewhere.client.state).toBe(NetworkClientState.Connected);
        const crowded = await rig.player({address: HOME});
        await rig.run(JOIN_TICKS);
        expect(crowded.client.rejectReason).toBe(NetworkRejectReason.TooManyNewPlayers);
    });

    test("from one IPv6 /48 are counted across its /64s, so it can't pose as endless networks, while another /48 still gets in", () => {
        let clock = 0;
        const store = new MemoryPlayerKeyStore(), settings = new PlayerSettings();
        settings.newPlayersEachAddress = 2;
        const players = new ServerPlayers(settings, () => store, () => clock), serverUrl = "memory://players:2";
        const joinsFrom = (networkKey: string): boolean => {
            const credential = playerCredentialFor(randomBytes(16), serverUrl), challenge = players.challengeFor(credential.tag);
            return typeof players.admit(credential.tag, challenge, {proof: playerProofOf(credential, challenge.nonce), verifierOrNone: credential.verifier, moveCode: ""}, networkKey) !== "number";
        };
        let admitted = 0;
        for (let sixtyFour = 0; sixtyFour < 100; sixtyFour++) if (joinsFrom(`2001:db8:1:${sixtyFour.toString(16)}::/64`)) admitted++;
        expect(admitted).toBe(32);
        expect(joinsFrom("2001:db8:2:0::/64")).toBe(true);
    });
});

describe("a move code", () => {
    test("used in one window is not undone by another window of the same browser", async () => {
        const rig = new PlayerRig(), old = await joined(rig), [{playerId}] = connectionsOf(rig), code = await codeOf(rig, old);
        const stale = await joined(rig), current = await joined(rig, {browser: stale.browser});
        moveCharacterHere(current.world, code);
        await rig.run(JOIN_TICKS);
        expect(stale.client.rejectReason).toBe(NetworkRejectReason.PlayingElsewhere);
        startAsNewPlayer(stale.world);
        await rig.run(JOIN_TICKS);
        expect([stale.client.state, connectionsOf(rig).map(connection => connection.playerId)]).toEqual([NetworkClientState.Connected, [playerId]]);
    });

    async function codeOf(rig: PlayerRig, player: RigPlayer): Promise<string> {
        askForMoveCode(player.world);
        await rig.run(5);
        return player.keyring.moveCode!;
    }

    test("moves the character to another device while it plays, and the old device is told and can start anew", async () => {
        const rig = new PlayerRig(), old = await joined(rig), [{id, playerId}] = connectionsOf(rig), code = await codeOf(rig, old);
        expect(MOVE_CODE.test(code)).toBe(true);
        const phone = await joined(rig), phonesFirstId = connectionsOf(rig)[1].playerId;
        moveCharacterHere(phone.world, ` ${code.toLowerCase().replace("-", " ")} `);
        await rig.run(JOIN_TICKS);
        expect(connectionsOf(rig).map(connection => [connection.id, connection.playerId])).toEqual([[id, playerId]]);
        expect([phone.client.state, old.client.state, old.client.rejectReason, old.keyring.notice]).toEqual([NetworkClientState.Connected, NetworkClientState.Disconnected, NetworkRejectReason.PlayerMoved, PlayerNotice.Moved]);
        old.client.reconnect();
        await rig.run(JOIN_TICKS);
        expect(old.client.rejectReason).toBe(NetworkRejectReason.PlayerMoved);
        startAsNewPlayer(old.world);
        await rig.run(JOIN_TICKS);
        const ids = connectionsOf(rig).map(connection => connection.playerId);
        expect([old.client.state, ids[0], ids.length, new Set([...ids, phonesFirstId]).size]).toEqual([NetworkClientState.Connected, playerId, 2, 3]);
        phone.client.disconnect();
        await rig.run(5);
        await joined(rig, {browser: phone.browser});
        expect(connectionsOf(rig)[1].playerId).toBe(playerId);
    });

    test("used on the same device changes the key, so that a stolen one is worth nothing", async () => {
        const rig = new PlayerRig(), player = await joined(rig), [{playerId}] = connectionsOf(rig), stolen = new MemorySaveDataStore(player.browser.texts), code = await codeOf(rig, player);
        moveCharacterHere(player.world, code);
        await rig.run(JOIN_TICKS);
        const thief = await rig.player({browser: stolen});
        await rig.run(JOIN_TICKS);
        expect([player.client.state, thief.client.rejectReason, connectionsOf(rig).map(connection => connection.playerId)]).toEqual([NetworkClientState.Connected, NetworkRejectReason.PlayerMoved, [playerId]]);
    });

    test("works once, ends after its time, and a newer one replaces it", async () => {
        const rig = new PlayerRig(settings => settings.moveCodeMinutes = 0.1), old = await joined(rig), [{playerId}] = connectionsOf(rig);
        const replaced = await codeOf(rig, old), ended = await codeOf(rig, old), phone = await joined(rig), phoneId = connectionsOf(rig)[1].playerId;
        for (const [code, waits] of [[replaced, 0], [ended, SECOND * 7]] as const) {
            await rig.run(waits);
            moveCharacterHere(phone.world, code);
            await rig.run(JOIN_TICKS * 2);
            expect([phone.keyring.notice, phone.client.state]).toEqual([PlayerNotice.CodeWrong, NetworkClientState.Connected]);
            expect(connectionsOf(rig).map(connection => connection.playerId).sort()).toEqual([playerId, phoneId].sort());
        }
        expect(old.keyring.moveCode).toBe(undefined);
        const used = await codeOf(rig, old);
        moveCharacterHere(phone.world, used);
        await rig.run(JOIN_TICKS);
        const second = await joined(rig);
        moveCharacterHere(second.world, used);
        await rig.run(JOIN_TICKS * 2);
        expect(second.keyring.notice).toBe(PlayerNotice.CodeWrong);
        expect(connectionsOf(rig).filter(connection => connection.playerId === playerId).length).toBe(1);
    });

    test("still arrives when the connection breaks between its use and the answer", async () => {
        const rig = new PlayerRig(), old = await joined(rig), [{playerId}] = connectionsOf(rig), code = await codeOf(rig, old), phone = await joined(rig);
        phone.keyring.useMoveCode(code);
        const kept = phone.browser.texts.get("playerKey");
        await rig.run(2);
        phone.client.disconnect();
        await rig.run(5);
        const {movingKey} = (JSON.parse(phone.browser.texts.get("playerKey") ?? kept!) as {data: {movingKey: string}}).data, credential = playerCredentialFor(bytesOfHex(movingKey), rig.server.url);
        const broken = await new Intruder(rig).sends(hello(credential.tag));
        await broken.sends({kind: NetworkMessageKind.PlayerProof, proof: playerProofOf(credential, broken.nonce), verifierOrNone: credential.verifier, moveCode: code.replace("-", "")});
        expect(broken.wasWelcomed).toBe(true);
        broken.link.close();
        await rig.run(5);
        await joined(rig, {browser: phone.browser});
        expect(connectionsOf(rig).filter(connection => connection.playerId === playerId && !connection.isAway).length).toBe(1);
    });

    test("can't be guessed: tries end for each address and in total, and a wrong one makes no player", async () => {
        const rig = new PlayerRig(settings => {
            settings.moveTriesEachAddress = 3;
            settings.moveTriesInTotal = 5;
        });
        const refusals: (NetworkRejectReason | undefined)[] = [];
        for (const address of [HOME, HOME, HOME, HOME, ELSEWHERE, ELSEWHERE, ELSEWHERE]) {
            const credential = playerCredentialFor(randomBytes(16), rig.server.url), intruder = await new Intruder(rig, address).sends(hello(credential.tag));
            await intruder.sends({kind: NetworkMessageKind.PlayerProof, proof: playerProofOf(credential, intruder.nonce), verifierOrNone: credential.verifier, moveCode: "ABCD2345"});
            refusals.push(intruder.refusal);
        }
        const wrong = NetworkRejectReason.MoveCodeWrong, tooMany = NetworkRejectReason.TooManyMoveTries;
        expect(refusals).toEqual([wrong, wrong, wrong, tooMany, wrong, wrong, tooMany]);
        expect(rig.keys.records.size).toBe(0);
    });

    test("is given only to somebody who plays, and not without end", async () => {
        const rig = new PlayerRig(settings => settings.moveCodesEachPlayer = 2), player = await joined(rig), codes: (string | undefined)[] = [];
        for (let i = 0; i < 3; i++) codes.push(await codeOf(rig, player));
        expect([new Set(codes.slice(0, 2)).size, codes[2], player.keyring.notice]).toEqual([2, undefined, PlayerNotice.TooManyTries]);
        const intruder = await new Intruder(rig).sends({kind: NetworkMessageKind.MoveCodeRequest});
        expect([intruder.link.closeReason, intruder.heard]).toEqual([NetworkCloseReason.ClosedByPeer, []]);
    });
});

describe("somebody who tries to be another player", () => {
    test("gains nothing from the recorded frames of a join", async () => {
        const rig = new PlayerRig(settings => settings.mostRejoinTries = 0), player = await joined(rig);
        player.client.disconnect();
        await rig.run(5);
        await joined(rig, {browser: player.browser});
        const replayed = new NetworkLink(rig.network.now), codec = new NetworkMessageCodec(), heard: NetworkMessageKind[] = [];
        const frames = player.transport.sent.filter(frame => frame[0] === 0).slice(0, 2);
        let connection!: NetworkTransportConnection;
        replayed.connect({connect: (url, handlers) => connection = rig.network.clientTransport.connect(url, handlers)}, rig.server.url);
        await rig.run(2);
        for (const frame of frames) {
            connection.send(frame);
            await rig.run(3);
            for (let payload = replayed.receive(); payload !== undefined; payload = replayed.receive()) {
                const message = codec.decode(payload);
                heard.push(message.kind);
                if (message.kind === NetworkMessageKind.Reject) expect(message.reason).toBe(NetworkRejectReason.PlayerNotProven);
            }
        }
        expect(frames.map(frame => frame[1])).toEqual([NetworkMessageKind.Hello, NetworkMessageKind.PlayerProof]);
        expect(heard).toEqual([NetworkMessageKind.PlayerChallenge, NetworkMessageKind.Reject]);
    });

    test("gains nothing from what the server keeps", async () => {
        const rig = new PlayerRig(), player = await joined(rig), {tag, verifier} = playerCredentialFor(bytesOfHex(keyOf(player)), rig.server.url);
        for (const secret of [verifier, tag, new Uint8Array(32)]) {
            const intruder = await new Intruder(rig).sends(hello(tag)), padded = new Uint8Array(32);
            padded.set(secret);
            await intruder.sends({kind: NetworkMessageKind.PlayerProof, proof: playerProofOf({secret: padded, verifier, tag}, intruder.nonce), verifierOrNone: verifier, moveCode: ""});
            expect([intruder.refusal, intruder.wasWelcomed]).toEqual([NetworkRejectReason.PlayerNotProven, false]);
        }
        expect(player.client.state).toBe(NetworkClientState.Connected);
    });

    test("gains nothing from a player who follows a link to another server", async () => {
        const rig = new PlayerRig(), player = await joined(rig), key = bytesOfHex(keyOf(player));
        const shownToEvil = playerCredentialFor(key, EVIL_URL), real = playerCredentialFor(key, rig.server.url);
        expect([hexOf(shownToEvil.tag) === hexOf(real.tag), hexOf(shownToEvil.secret) === hexOf(real.secret)]).toEqual([false, false]);
        const visitor = await joined(rig, {browser: player.browser, connectTo: EVIL_URL, realUrl: rig.server.url});
        expect(visitor.transport.urls).toEqual([EVIL_URL]);
        expect(new Set(connectionsOf(rig).map(connection => connection.playerId)).size).toBe(2);
        expect(player.client.state).toBe(NetworkClientState.Connected);
    });

    test("can't send a verifier or tag of their own for a known player, or skip the challenge", async () => {
        const rig = new PlayerRig(), player = await joined(rig), known = playerCredentialFor(bytesOfHex(keyOf(player)), rig.server.url), own = playerCredentialFor(randomBytes(16), rig.server.url);
        const swapped = await new Intruder(rig).sends(hello(known.tag));
        await swapped.sends({kind: NetworkMessageKind.PlayerProof, proof: playerProofOf(own, swapped.nonce), verifierOrNone: own.verifier, moveCode: ""});
        const foreignTag = await new Intruder(rig).sends(hello(randomBytes(16)));
        await foreignTag.sends({kind: NetworkMessageKind.PlayerProof, proof: playerProofOf(own, foreignTag.nonce), verifierOrNone: own.verifier, moveCode: ""});
        expect([swapped.refusal, foreignTag.refusal]).toEqual([NetworkRejectReason.PlayerNotProven, NetworkRejectReason.PlayerNotProven]);
        const early = await new Intruder(rig).sends({kind: NetworkMessageKind.PlayerProof, proof: new Uint8Array(32), verifierOrNone: undefined, moveCode: ""}), nobody = await new Intruder(rig).sends(hello());
        expect([early.link.closeReason, early.wasWelcomed, nobody.refusal]).toEqual([NetworkCloseReason.ClosedByPeer, false, NetworkRejectReason.PlayerNeeded]);
        expect(connectionsOf(rig).length).toBe(1);
    });
});

describe("the limits of a server", () => {
    test("a full server says so kindly, and somebody who was away still gets their place", async () => {
        const rig = new PlayerRig((_, network) => network.maxConnections = 2);
        const first = await joined(rig);
        await joined(rig);
        const late = await rig.player();
        first.transport.cut();
        await rig.run(JOIN_TICKS * 2);
        expect([late.client.rejectReason, late.client.closeDetail]).toEqual([NetworkRejectReason.ServerFull, "This server is full right now. Please try again in a few minutes."]);
        expect([first.client.state, connectionsOf(rig)[0].rejoins]).toEqual([NetworkClientState.Connected, 1]);
    });

    test("one address holds only its share of connections, those that are still joining included, and others get in", async () => {
        const rig = new PlayerRig((_, network) => network.maxConnectionsPerAddress = 3);
        const halfOpen = [new Intruder(rig, HOME), new Intruder(rig, HOME)];
        await joined(rig, {address: HOME});
        const refused = await rig.player({address: HOME});
        await joined(rig, {address: ELSEWHERE});
        expect(refused.client.rejectReason).toBe(NetworkRejectReason.TooManyFromHere);
        halfOpen[0].link.close();
        await rig.run(3);
        refused.client.reconnect();
        await rig.run(JOIN_TICKS);
        expect(refused.client.state).toBe(NetworkClientState.Connected);
    });

    test("characters that wait count for the address of their player, who still gets their own back", async () => {
        const rig = new PlayerRig((settings, network) => {
            settings.mostRejoinTries = 0;
            network.maxConnectionsPerAddress = 3;
        });
        const players = [await joined(rig, {address: HOME}), await joined(rig, {address: HOME}), await joined(rig, {address: HOME})];
        for (const {transport} of players) transport.cut();
        await rig.run(5);
        const fourth = await rig.player({address: HOME});
        await rig.run(JOIN_TICKS);
        expect([fourth.client.rejectReason, connectionsOf(rig).length]).toEqual([NetworkRejectReason.TooManyFromHere, 3]);
        players[1].client.reconnect();
        await joined(rig, {address: ELSEWHERE});
        expect([players[1].client.state, connectionsOf(rig)[1].rejoins]).toEqual([NetworkClientState.Connected, 1]);
    });

    test("connections that only begin to join are dropped after their time, and a crowd of them keeps nobody out", async () => {
        const rig = new PlayerRig((_, network) => {
            network.maxJoining = 20;
            network.joinTimeoutMs = 3000;
        }), {server} = rig.server;
        await rig.run(1);
        const crowd = Array.from({length: 100}, () => new Intruder(rig));
        await rig.run(1);
        expect(server.pendingCount).toBe(20);
        await joined(rig);
        for (let tick = 0; tick < SECOND * 3; tick++) {
            for (const {link} of crowd) link.update();
            await rig.run(1);
        }
        expect([server.pendingCount, connectionsOf(rig).length]).toEqual([0, 1]);
    });

    test("that are full free a place from the source that crowds them most, so a lone newcomer is not pushed out by a flood", async () => {
        const rig = new PlayerRig((_, network) => {
            network.maxJoining = 3;
            network.maxConnectionsPerAddress = 0;
        });
        const newcomer = new Intruder(rig, "203.0.113.9");
        await rig.run(2);
        for (let i = 0; i < 15; i++) {
            void new Intruder(rig, "198.51.100.1");
            await rig.run(1);
        }
        expect(newcomer.link.state).not.toBe(NetworkLinkState.Closed);
        expect(rig.server.server.pendingCount).toBe(3);
    });

    test("new players from one address are limited, known ones are not", async () => {
        const rig = new PlayerRig(settings => {
            settings.newPlayersEachAddress = 2;
            settings.rejoinSeconds = 0;
        });
        const known = await joined(rig, {address: HOME});
        await joined(rig, {address: HOME});
        const third = await rig.player({address: HOME});
        known.client.disconnect();
        await rig.run(JOIN_TICKS);
        expect(third.client.rejectReason).toBe(NetworkRejectReason.TooManyNewPlayers);
        await joined(rig, {address: HOME, browser: known.browser});
        await joined(rig, {address: ELSEWHERE});
    });
});

describe("the shared move-code total", () => {
    const STANDALONE_SERVER_URL = "memory://players:1";
    const WRONG_GUESSES = 300;

    function admits(players: ServerPlayers, credential: PlayerCredential, address: string | undefined, moveCode: string): AdmittedPlayer | NetworkRejectReason {
        const challenge = players.challengeFor(credential.tag);
        return players.admit(credential.tag, challenge, {proof: playerProofOf(credential, challenge.nonce), verifierOrNone: credential.verifier, moveCode}, address);
    }

    test("is far above what per-address guessing reaches, so a clean owner's code still works after a storm of wrong guesses that would have used up the old total", () => {
        let clock = 0;
        const store = new MemoryPlayerKeyStore(), players = new ServerPlayers(new PlayerSettings(), () => store, () => clock);
        const owner = playerCredentialFor(randomBytes(16), STANDALONE_SERVER_URL);
        expect(typeof admits(players, owner, "owner.home", "")).not.toBe("number");
        const moveCode = players.newMoveCodeFor(owner.tag);
        let lockedOutByTotal = false;
        for (let i = 0; i < WRONG_GUESSES; i++) {
            if (admits(players, playerCredentialFor(randomBytes(16), STANDALONE_SERVER_URL), `198.51.100.${i}`, "ABCD-2345") === NetworkRejectReason.TooManyMoveTries) lockedOutByTotal = true;
        }
        const phone = playerCredentialFor(randomBytes(16), STANDALONE_SERVER_URL);
        expect(lockedOutByTotal).toBe(false);
        expect(typeof admits(players, phone, "owners.clean.phone", moveCode?.code ?? "")).not.toBe("number");
    });
});

describe("game messages of a kind", () => {
    test("arrive with their value and sender, and too many are left out without ending the connection", async () => {
        const rig = new PlayerRig(), player = await joined(rig), heard: [number, number][] = [], answers: number[] = [];
        rig.server.server.receive(CHEER, ({loudness}, sender) => {
            heard.push([loudness, sender.id]);
            rig.server.server.sendToAll(CHEER, {loudness: loudness * 10});
        });
        player.client.receive(CHEER, ({loudness}) => void answers.push(loudness));
        const sent = [1, 2, 3].map(loudness => player.client.send(CHEER, {loudness}));
        await rig.run(5);
        expect([sent, heard, answers]).toEqual([[true, true, false], [[1, 1], [2, 1]], [10, 20]]);
        await rig.run(SECOND);
        expect(player.client.send(CHEER, {loudness: 4})).toBe(true);
        for (let i = 0; i < 50; i++) (player.client as unknown as {link: NetworkLink}).link.send(new NetworkMessageCodec().encode({kind: NetworkMessageKind.KindMessage, number: 3, payload: new TextEncoder().encode("{\"loudness\":5}")}));
        await rig.run(5);
        expect([player.client.state, heard.length, rig.server.server.droppedMessageCount]).toEqual([NetworkClientState.Connected, 3, 50]);
    });

    test("that are broken, too large or unknown end the connection, and the character waits for the real player", async () => {
        const rig = new PlayerRig(settings => settings.mostRejoinTries = 0);
        rig.server.server.receive(CHEER, () => undefined);
        for (const [number, text] of [[3, "{"], [3, "{\"loudness\":-1}"], [3, `{"loudness":1,"x":"${"a".repeat(300)}"}`], [3, "null"], [3, ""], [9, "{}"]] as const) {
            const player = await joined(rig);
            (player.client as unknown as {link: NetworkLink}).link.send(new NetworkMessageCodec().encode({kind: NetworkMessageKind.KindMessage, number, payload: new TextEncoder().encode(text)}));
            await rig.run(5);
            expect([text, player.client.state]).toEqual([text, NetworkClientState.Disconnected]);
        }
        expect(connectionsOf(rig).every(connection => connection.isAway)).toBe(true);
    });
});
