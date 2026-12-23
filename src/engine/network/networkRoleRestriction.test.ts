import {describe, expect, test} from "../testing/harness";
import {createSystems, NetworkRoles, System, SystemGroup} from "../core";
import type {SystemCtor, World} from "../core";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {NETWORK_SESSION_STEP_MS, NetworkSessions} from "../testing/networkSessions";
import type {ClientSession} from "../testing/networkSessions";
import {NetworkClientState} from "./networkClient";
import {restrictToNetworkRoles, systemClassesOutsideNetworkRoles} from "./networkRoleRestriction";
import {NetworkClientSystem, NetworkServerSystem} from "./networkSystems";

const HANDSHAKE_MS = 100;
const ONE_FRAME_MS = NETWORK_SESSION_STEP_MS;
const ROUNDS_ONLINE = 2;
const DEFAULT_LINK_SETTINGS = undefined;

class ServerOnlySystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public onUpdate(): void {
    }
}

class ClientOnlySystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public onUpdate(): void {
    }
}

class SharedSystem extends System {
    public onUpdate(): void {
    }
}

class ServerOnlyGroup extends SystemGroup {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }
}

class ClientSystemInServerGroup extends System {
    protected override systemGroup(): (new () => SystemGroup) | undefined {
        return ServerOnlyGroup;
    }

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public onUpdate(): void {
    }
}

class SharedGroup extends SystemGroup {
}

class ServerSystemInSharedGroup extends System {
    protected override systemGroup(): (new () => SystemGroup) | undefined {
        return SharedGroup;
    }

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public onUpdate(): void {
    }
}

class ClientSystemInSharedGroup extends System {
    protected override systemGroup(): (new () => SystemGroup) | undefined {
        return SharedGroup;
    }

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public onUpdate(): void {
    }
}

const GAME_SYSTEMS: readonly SystemCtor<System>[] = [
    ServerOnlySystem,
    ClientOnlySystem,
    SharedSystem,
    ClientSystemInServerGroup,
    ServerSystemInSharedGroup,
    ClientSystemInSharedGroup,
];
const REMOVED_ON_CLIENT: readonly SystemCtor<System>[] = [ServerOnlySystem, ServerOnlyGroup, ClientSystemInServerGroup, ServerSystemInSharedGroup, NetworkServerSystem];
const KEPT_ON_CLIENT: readonly SystemCtor<System>[] = [ClientOnlySystem, SharedSystem, SharedGroup, ClientSystemInSharedGroup, NetworkClientSystem];

function systemsIn(world: World): string[] {
    return [...world.systems()].map(system => system.constructor.name);
}

function missingFrom(world: World, systems: readonly SystemCtor<System>[]): SystemCtor<System>[] {
    return systems.filter(system => !world.hasSystem(system));
}

function expectClientOnly(world: World): void {
    expect(missingFrom(world, [...REMOVED_ON_CLIENT, ...KEPT_ON_CLIENT])).toEqual([...REMOVED_ON_CLIENT]);
}

function groupMembers(world: World, group: SystemCtor<SystemGroup>): string[] {
    return world.tryGetSystem(group)!.systems.map(system => system.constructor.name);
}

interface OnlineSessions {
    readonly sessions: NetworkSessions;
    readonly server: World;
    readonly url: string;
}

function onlineSessions(): OnlineSessions {
    const sessions = new NetworkSessions();
    const {world, url} = sessions.serverWorld();
    createSystems(world, GAME_SYSTEMS, NetworkRoles.Server);
    return {sessions, server: world, url};
}

function offlineCapableClient(sessions: NetworkSessions): ClientSession {
    const session = sessions.clientWorld(DEFAULT_LINK_SETTINGS, NetworkRoles.ClientAndServer);
    createSystems(session.world, GAME_SYSTEMS);
    return session;
}

test("restrictToNetworkRoles removes the systems systemClassesOutsideNetworkRoles names: those whose roles exclude the given ones, and every member of a removed group", () => {
    const {world} = offlineCapableClient(new NetworkSessions());
    const before = systemsIn(world);
    expect(restrictToNetworkRoles(world, NetworkRoles.ClientAndServer)).toEqual([]);
    const classes = systemClassesOutsideNetworkRoles(world, NetworkRoles.Client);
    expect([...REMOVED_ON_CLIENT, ...KEPT_ON_CLIENT].filter(system => classes.includes(system))).toEqual([...REMOVED_ON_CLIENT]);
    expect(systemsIn(world)).toEqual(before);
    const removed = restrictToNetworkRoles(world, NetworkRoles.Client).map(system => system.constructor.name);
    expect([removed.includes(ServerOnlyGroup.name), removed.includes(ClientSystemInServerGroup.name)]).toEqual([true, false]);
    expectClientOnly(world);
    expect(groupMembers(world, SharedGroup)).toEqual([ClientSystemInSharedGroup.name]);
    expect(restrictToNetworkRoles(world, NetworkRoles.Client)).toEqual([]);
});

describe("NetworkClientSystem role restriction", () => {
    test("a client keeps every system offline, drops the server-only ones once connected, and gets them and their group members back the frame after it disconnects, each time it plays online", () => {
        const {sessions, server, url} = onlineSessions();
        const {world, client} = offlineCapableClient(sessions);
        const serverSystems = systemsIn(server);
        for (let round = 0; round < ROUNDS_ONLINE; round++) {
            sessions.run(HANDSHAKE_MS);
            expect(missingFrom(world, [...REMOVED_ON_CLIENT, ...KEPT_ON_CLIENT])).toEqual([]);
            expect(groupMembers(world, ServerOnlyGroup)).toEqual([ClientSystemInServerGroup.name]);
            expect(groupMembers(world, SharedGroup).sort()).toEqual([ClientSystemInSharedGroup.name, ServerSystemInSharedGroup.name].sort());
            client.connect(url);
            sessions.run(HANDSHAKE_MS);
            expect(client.state).toBe(NetworkClientState.Connected);
            expectClientOnly(world);
            client.disconnect();
            sessions.run(ONE_FRAME_MS);
            expect(client.state).toBe(NetworkClientState.Disconnected);
            expectClientOnly(world);
            sessions.run(ONE_FRAME_MS);
        }
        expect(serverSystems.filter(name => !systemsIn(server).includes(name))).toEqual([]);
    });

    test("a client that connects again in the frame it disconnected stays client-only", () => {
        const {sessions, url} = onlineSessions();
        const {world, client} = offlineCapableClient(sessions);
        client.connect(url);
        sessions.run(HANDSHAKE_MS);
        client.disconnect();
        sessions.run(ONE_FRAME_MS);
        client.connect(url);
        sessions.run(HANDSHAKE_MS);
        expect(client.state).toBe(NetworkClientState.Connected);
        expectClientOnly(world);
    });

    test("a server-only system created after the client connected is removed again, with an error naming it, and comes back after the client disconnects", () => {
        const {sessions, url} = onlineSessions();
        const {world, client} = offlineCapableClient(sessions);
        client.connect(url);
        sessions.run(HANDSHAKE_MS);
        world.getOrCreateSystem(ServerOnlySystem);
        const errors = consoleMessagesDuring("error", () => sessions.run(HANDSHAKE_MS));
        expect(world.hasSystem(ServerOnlySystem)).toBe(false);
        expect(errors.length).toBe(1);
        expect(errors[0].includes(ServerOnlySystem.name)).toBe(true);
        client.disconnect();
        sessions.run(HANDSHAKE_MS);
        expect(world.hasSystem(ServerOnlySystem)).toBe(true);
    });
});
