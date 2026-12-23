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

function missingFrom(world: World, names: readonly string[]): string[] {
    const present = systemsIn(world);
    return names.filter(name => !present.includes(name));
}

function presentIn(world: World, systems: readonly SystemCtor<System>[]): boolean[] {
    return systems.map(system => world.hasSystem(system));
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

describe("restrictToNetworkRoles", () => {
    test("removes the systems and groups whose roles exclude the given ones, with every member of a removed group, and returns them", () => {
        const {sessions} = onlineSessions();
        const {world} = offlineCapableClient(sessions);
        expect(presentIn(world, REMOVED_ON_CLIENT)).toEqual(REMOVED_ON_CLIENT.map(() => true));
        const removed = restrictToNetworkRoles(world, NetworkRoles.Client).map(system => system.constructor.name);
        expect(removed.includes(ServerOnlyGroup.name)).toBe(true);
        expect(removed.includes(ClientSystemInServerGroup.name)).toBe(false);
        expect(presentIn(world, REMOVED_ON_CLIENT)).toEqual(REMOVED_ON_CLIENT.map(() => false));
        expect(presentIn(world, KEPT_ON_CLIENT)).toEqual(KEPT_ON_CLIENT.map(() => true));
        expect(groupMembers(world, SharedGroup)).toEqual([ClientSystemInSharedGroup.name]);
        expect(restrictToNetworkRoles(world, NetworkRoles.Client)).toEqual([]);
    });

    test("systemClassesOutsideNetworkRoles names what restrictToNetworkRoles would remove, members of removed groups included, and removes nothing", () => {
        const {sessions} = onlineSessions();
        const {world} = offlineCapableClient(sessions);
        const before = systemsIn(world);
        const classes = systemClassesOutsideNetworkRoles(world, NetworkRoles.Client);
        expect(REMOVED_ON_CLIENT.filter(system => !classes.includes(system))).toEqual([]);
        expect(KEPT_ON_CLIENT.filter(system => classes.includes(system))).toEqual([]);
        expect(systemsIn(world)).toEqual(before);
    });

    test("leaves a world alone when every system shares a role with the given ones", () => {
        const {sessions} = onlineSessions();
        const {world} = offlineCapableClient(sessions);
        const before = systemsIn(world);
        expect(restrictToNetworkRoles(world, NetworkRoles.ClientAndServer)).toEqual([]);
        expect(systemsIn(world)).toEqual(before);
    });
});

describe("NetworkClientSystem role restriction", () => {
    test("a client that reaches Connected drops its server-only systems and groups and keeps client and shared ones", () => {
        const {sessions, url} = onlineSessions();
        const {world, client} = offlineCapableClient(sessions);
        sessions.run(HANDSHAKE_MS);
        expect(presentIn(world, REMOVED_ON_CLIENT)).toEqual(REMOVED_ON_CLIENT.map(() => true));
        client.connect(url);
        sessions.run(HANDSHAKE_MS);
        expect(client.state).toBe(NetworkClientState.Connected);
        expect(presentIn(world, REMOVED_ON_CLIENT)).toEqual(REMOVED_ON_CLIENT.map(() => false));
        expect(presentIn(world, KEPT_ON_CLIENT)).toEqual(KEPT_ON_CLIENT.map(() => true));
    });

    test("a client stays client-only the frame it disconnects and gets every removed system and group member back the frame after", () => {
        const {sessions, url} = onlineSessions();
        const {world, client} = offlineCapableClient(sessions);
        client.connect(url);
        sessions.run(HANDSHAKE_MS);
        client.disconnect();
        sessions.run(ONE_FRAME_MS);
        expect(client.state).toBe(NetworkClientState.Disconnected);
        expect(presentIn(world, REMOVED_ON_CLIENT)).toEqual(REMOVED_ON_CLIENT.map(() => false));
        sessions.run(ONE_FRAME_MS);
        expect(presentIn(world, REMOVED_ON_CLIENT)).toEqual(REMOVED_ON_CLIENT.map(() => true));
        expect(presentIn(world, KEPT_ON_CLIENT)).toEqual(KEPT_ON_CLIENT.map(() => true));
        expect(groupMembers(world, ServerOnlyGroup)).toEqual([ClientSystemInServerGroup.name]);
        expect(groupMembers(world, SharedGroup).sort()).toEqual([ClientSystemInSharedGroup.name, ServerSystemInSharedGroup.name].sort());
    });

    test("a restored client that connects again drops its server-only systems again", () => {
        const {sessions, url} = onlineSessions();
        const {world, client} = offlineCapableClient(sessions);
        client.connect(url);
        sessions.run(HANDSHAKE_MS);
        client.disconnect();
        sessions.run(HANDSHAKE_MS);
        expect(presentIn(world, REMOVED_ON_CLIENT)).toEqual(REMOVED_ON_CLIENT.map(() => true));
        client.connect(url);
        sessions.run(HANDSHAKE_MS);
        expect(client.state).toBe(NetworkClientState.Connected);
        expect(presentIn(world, REMOVED_ON_CLIENT)).toEqual(REMOVED_ON_CLIENT.map(() => false));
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
        expect(presentIn(world, REMOVED_ON_CLIENT)).toEqual(REMOVED_ON_CLIENT.map(() => false));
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

    test("an offline world that never connects keeps every system", () => {
        const {sessions} = onlineSessions();
        const {world} = offlineCapableClient(sessions);
        const before = systemsIn(world);
        sessions.run(HANDSHAKE_MS);
        expect(missingFrom(world, before)).toEqual([]);
    });

    test("a server world keeps its systems while clients connect", () => {
        const {sessions, server, url} = onlineSessions();
        const before = systemsIn(server);
        const {client} = offlineCapableClient(sessions);
        client.connect(url);
        sessions.run(HANDSHAKE_MS);
        expect(client.state).toBe(NetworkClientState.Connected);
        expect(missingFrom(server, before)).toEqual([]);
    });
});
