import {createSystems} from "../core";
import type {World} from "../core";
import {LocalGameServer, LocalGameServerState} from "../network/localGameServer";
import type {LocalGameServerLauncher, RunningLocalGameServer} from "../network/localGameServerLauncher";
import {NetworkClientState} from "../network/networkClient";
import {NetworkSettings} from "../network/networkSettings";
import {describe, expect, test} from "../testing/harness";
import {memoryNetworkUrl} from "../testing/memoryNetwork";
import {NetworkSessions} from "../testing/networkSessions";
import type {ClientSession, ServerSession} from "../testing/networkSessions";
import {nextTask} from "../testing/promises";
import {CoopRole, coopSessionOf, CoopStage, hostCoop, joinCoop, leaveCoop, takeCoopEnded} from "./coopSession";
import type {CoopSession} from "./coopSession";
import {coopSettingsOf} from "./coopSettings";
import {COOP_SYSTEMS} from "./coopSystems";
import {hostedJoinAddressesOf} from "./hostedJoinAddresses";
import {rememberJoinedAddress, savedJoinAddresses} from "./recentJoinAddresses";

const SETTLE_MS = 100;
const PORT = 7777;
const UNUSED_PORT = 4321;
const KEPT_ADDRESSES = 2;
const ADDRESS = "gamebox:7777";
const LAN_ADDRESS = "192.168.1.20";
const PORT_IN_USE = "port 7777 is already in use";

interface JoiningPlayer extends ClientSession {
    readonly sessions: NetworkSessions;
    readonly server: ServerSession;
    readonly session: CoopSession;
}

function playerBesideServer(): JoiningPlayer {
    const sessions = new NetworkSessions(), server = sessions.serverWorld(), player = sessions.clientWorld();
    createSystems(player.world, COOP_SYSTEMS);
    return {...player, sessions, server, session: coopSessionOf(player.world)};
}

function joinedPlayer(): JoiningPlayer {
    const player = playerBesideServer();
    joinCoop(player.world, {url: player.server.url, address: ADDRESS, port: PORT});
    player.sessions.run(SETTLE_MS);
    return player;
}

function hostingWith(world: World, launch: () => Promise<RunningLocalGameServer>, lanAddresses: readonly string[]): LocalGameServer {
    const launcher: LocalGameServerLauncher = {unavailableReason: undefined, launch, lanAddresses: () => lanAddresses};
    return world.resources.insert(new LocalGameServer(launcher, PORT));
}

describe("CoopSessionSystem", () => {
    test("a joined address is remembered, and the connection ending tells why once", () => {
        const {world, session, server, sessions} = joinedPlayer();
        expect([session.stage, session.role, savedJoinAddresses(world).recent]).toEqual([CoopStage.Connected, CoopRole.Joining, [ADDRESS]]);
        server.server.close();
        sessions.run(SETTLE_MS);
        expect([session.stage, session.notice?.message]).toEqual([CoopStage.Idle, coopSettingsOf(world).hostEnded]);
        expect([takeCoopEnded(world), takeCoopEnded(world)]).toEqual([true, false]);
    });

    test("a full server and a host who sends a player away are explained in the server's own words", () => {
        const full = playerBesideServer();
        full.server.world.resources.getOrCreate(NetworkSettings).maxConnections = 1;
        full.sessions.clientWorld().client.connect(full.server.url);
        full.sessions.run(SETTLE_MS);
        joinCoop(full.world, {url: full.server.url, address: ADDRESS, port: PORT});
        full.sessions.run(SETTLE_MS);
        expect([full.session.stage, full.session.notice?.heading, full.session.notice?.message]).toEqual([CoopStage.Idle, coopSettingsOf(full.world).joinFailedHeading, "This server is full right now. Please try again in a few minutes."]);
        const {server, sessions, session} = joinedPlayer();
        server.server.dismiss(server.server.connections[0], "See you tomorrow.");
        sessions.run(SETTLE_MS);
        expect([session.stage, session.notice?.message]).toEqual([CoopStage.Idle, "See you tomorrow."]);
    });

    test("leaving ends the session without a notice", () => {
        const {world, client, session, sessions} = joinedPlayer();
        leaveCoop(world);
        sessions.run(SETTLE_MS);
        expect([client.state, session.stage, session.notice, takeCoopEnded(world)]).toEqual([NetworkClientState.Disconnected, CoopStage.Idle, undefined, true]);
    });

    test("an ending nobody took is forgotten when the next session begins", () => {
        const {world, session, server, sessions} = joinedPlayer();
        leaveCoop(world);
        sessions.run(SETTLE_MS);
        expect(session.ended).toBe(true);
        joinCoop(world, {url: server.url, address: ADDRESS, port: PORT});
        sessions.run(SETTLE_MS);
        expect([session.stage, takeCoopEnded(world)]).toEqual([CoopStage.Connected, false]);
    });

    test("an address nothing answers at is explained, isn't remembered and ends no session", () => {
        const {world, session, sessions} = playerBesideServer();
        joinCoop(world, {url: memoryNetworkUrl(UNUSED_PORT), address: ADDRESS, port: UNUSED_PORT});
        sessions.run(SETTLE_MS);
        expect([session.stage, session.notice?.heading]).toEqual([CoopStage.Idle, coopSettingsOf(world).joinFailedHeading]);
        expect([session.notice?.message.includes(ADDRESS), session.notice?.message.includes(`port ${UNUSED_PORT}`)]).toEqual([true, true]);
        expect([savedJoinAddresses(world).recent, takeCoopEnded(world)]).toEqual([[], false]);
    });

    test("a connection made elsewhere is followed like a joined one", () => {
        const {client, session, server, sessions} = playerBesideServer();
        client.connect(server.url);
        sessions.run(SETTLE_MS);
        expect(session.stage).toBe(CoopStage.Connected);
    });

    test("a server that can't start is explained and stopped", async () => {
        const {world, session, sessions} = playerBesideServer(), local = hostingWith(world, () => Promise.reject(new Error(PORT_IN_USE)), []);
        hostCoop(world);
        expect([session.stage, session.role]).toEqual([CoopStage.StartingServer, CoopRole.Hosting]);
        await nextTask();
        sessions.run(SETTLE_MS);
        expect([session.stage, local.state]).toEqual([CoopStage.Idle, LocalGameServerState.Stopped]);
        expect(session.notice).toEqual({heading: coopSettingsOf(world).hostFailedHeading, message: PORT_IN_USE});
    });

    test("a host's friends join any of its network addresses, or its port when it has none", async () => {
        for (const [lanAddresses, shown] of [[[LAN_ADDRESS], `${LAN_ADDRESS}:${PORT}`], [[], `port ${PORT}, no network found`]] as const) {
            const {world} = playerBesideServer();
            hostingWith(world, () => Promise.resolve({port: PORT, stop: () => undefined}), lanAddresses);
            expect(hostedJoinAddressesOf(world)).toEqual([]);
            hostCoop(world);
            await nextTask();
            expect(hostedJoinAddressesOf(world)).toEqual([shown]);
        }
    });
});

describe("recent join addresses", () => {
    test("the newest comes first, once, and the oldest is dropped", () => {
        const {world} = playerBesideServer();
        for (const address of ["a:1", "b:1", "a:1", "c:1"]) rememberJoinedAddress(world, address, KEPT_ADDRESSES);
        expect(savedJoinAddresses(world)).toEqual({last: "c:1", recent: ["c:1", "a:1"]});
    });
});
