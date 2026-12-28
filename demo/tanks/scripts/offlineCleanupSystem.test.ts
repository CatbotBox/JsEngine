import {createSystems, EntityQuery, NetworkRoles, World} from "@jsengine/engine/core";
import {DEFAULT_NETWORK_LINK_SETTINGS, NETWORK_SYSTEMS, NetworkClient, NetworkClientState, NetworkId, NetworkServer} from "@jsengine/engine/network";
import {describe, expect, MemoryNetwork, memoryNetworkUrl, MemoryPlatform, test} from "@jsengine/engine/testing";
import {OfflineEntity, Shell} from "./components";
import {OfflineCleanupSystem} from "./offlineCleanupSystem";

const ANY_FREE_PORT = 0;
const NETWORK_SEED = 20261228;
const STEP_MS = 10;
const STEPS_TO_CONNECT = 20;
const SENT_ID = 7;
const ONE = 1;
const NONE = 0;

function worldWith(roles: NetworkRoles): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, NETWORK_SYSTEMS, roles);
    createSystems(world, [OfflineCleanupSystem]);
    return world;
}

function serve(world: World, network: MemoryNetwork): string {
    return memoryNetworkUrl(world.resources.getOrCreate(NetworkServer).listen(network.serverTransport, ANY_FREE_PORT, DEFAULT_NETWORK_LINK_SETTINGS, network.now).port);
}

function countOf(world: World, component: typeof Shell | typeof OfflineEntity): number {
    return new EntityQuery(world, [component]).entityCountIncludingDisabled();
}

function addTitleBattle(world: World): void {
    world.entityManager.createEntity("title tank", [new OfflineEntity()]);
    world.entityManager.createEntity("title shell", [new Shell()]);
}

describe("the title screen's battle", () => {
    test("is gone with its shells once the page is in a match, and the match's own shells stay", () => {
        const network = new MemoryNetwork({seed: NETWORK_SEED}), server = worldWith(NetworkRoles.Server), page = worldWith(NetworkRoles.Client);
        const client = page.resources.insert(new NetworkClient(network.clientTransport, network.now)), url = serve(server, network);
        addTitleBattle(page);
        page.step();
        expect([countOf(page, OfflineEntity), countOf(page, Shell)]).toEqual([ONE, ONE]);
        client.connect(url);
        for (let step = 0; step < STEPS_TO_CONNECT; step++) {
            network.advance(STEP_MS);
            server.step();
            page.step();
        }
        expect(client.state).toBe(NetworkClientState.Connected);
        expect([countOf(page, OfflineEntity), countOf(page, Shell)]).toEqual([NONE, NONE]);
        page.entityManager.createEntity("sent shell", [new Shell(), new NetworkId(SENT_ID)]);
        page.step();
        expect(countOf(page, Shell)).toBe(ONE);
    });

    test("leaves a server's shells alone", () => {
        const world = worldWith(NetworkRoles.Server);
        serve(world, new MemoryNetwork({seed: NETWORK_SEED}));
        addTitleBattle(world);
        for (let step = 0; step < STEPS_TO_CONNECT; step++) world.step();
        expect([countOf(world, OfflineEntity), countOf(world, Shell)]).toEqual([NONE, ONE]);
    });
});
