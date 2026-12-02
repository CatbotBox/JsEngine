import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {createSystems} from "../../engine/core";
import type {World} from "../../engine/core";
import {NetworkClient} from "../../engine/network/networkClient";
import {NetworkServer} from "../../engine/network/networkServer";
import {NetworkStats} from "../../engine/network/networkStats";
import {NETWORK_SYSTEMS} from "../../engine/network/networkSystems";
import {MemoryNetwork} from "../../engine/testing/memoryNetwork";
import {EditorNetworkServer} from "./editorNetworkServer";
import {ask, disposeEditorWorlds, editorWorld, failureOf, framesPass} from "./service/editorServiceTestHarness";
import type {Harnessed} from "./service/editorServiceTestHarness";

const NETWORK_SEED = 20261201;

afterEach(() => disposeEditorWorlds());

interface NetworkedEditorWorld {
    readonly harnessed: Harnessed;
    readonly client: NetworkClient;
}

function networkedEditorWorld(network: MemoryNetwork): NetworkedEditorWorld {
    let client: NetworkClient | undefined;
    const harnessed = editorWorld((world: World) => {
        createSystems(world, NETWORK_SYSTEMS);
        client = world.resources.insert(new NetworkClient(network.clientTransport, () => world.platform.now()));
    }, {gameplaySystems: NETWORK_SYSTEMS, networkServer: world => new EditorNetworkServer(world, network.serverTransport)});
    return {harnessed, client: client!};
}

describe("editor network server", () => {
    test("hosting is refused while editing and answers not listening when the world has no network host", async () => {
        const harnessed = editorWorld();
        expect((await failureOf(ask(harnessed, {op: "startNetworkServer"}))).includes("while editing")).toBe(true);
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await ask(harnessed, {op: "startNetworkServer"})).toEqual({listening: false});
        expect(harnessed.world.resources.tryGet(NetworkServer)).toBeUndefined();
    });

    test("a world without the network systems cannot host", async () => {
        const network = new MemoryNetwork({seed: NETWORK_SEED});
        const harnessed = editorWorld(undefined, {networkServer: world => new EditorNetworkServer(world, network.serverTransport)});
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await ask(harnessed, {op: "startNetworkServer"})).toEqual({listening: false});
        expect(harnessed.world.resources.tryGet(NetworkServer)).toBeUndefined();
    });

    test("during play the world hosts with its own client set aside, and stop closes the server before restoring", async () => {
        const network = new MemoryNetwork({seed: NETWORK_SEED});
        const {harnessed, client} = networkedEditorWorld(network);
        const resources = harnessed.world.resources;
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await ask(harnessed, {op: "startNetworkServer"})).toEqual({listening: true});
        const server = resources.tryGet(NetworkServer);
        expect(server?.isListening).toBe(true);
        expect(resources.tryGet(NetworkClient)).toBeUndefined();
        expect(await ask(harnessed, {op: "startNetworkServer"})).toEqual({listening: true});
        expect(await framesPass(harnessed)).toBe(true);
        const {stats} = await ask(harnessed, {op: "getNetworkStats"});
        expect(stats?.connectionCount).toBe(0);
        expect(stats?.ghostCount).toBe(0);
        await ask(harnessed, {op: "setMode", mode: "edit"});
        expect(server?.isListening).toBe(false);
        expect(resources.tryGet(NetworkServer)).toBeUndefined();
        expect(resources.tryGet(NetworkStats)).toBeUndefined();
        expect(resources.tryGet(NetworkClient)).toBe(client);
        expect(await ask(harnessed, {op: "getNetworkStats"})).toEqual({stats: null});
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await ask(harnessed, {op: "startNetworkServer"})).toEqual({listening: true});
        expect(resources.tryGet(NetworkServer)?.isListening).toBe(true);
    });

    test("single-player play leaves the world's client and resources alone", async () => {
        const network = new MemoryNetwork({seed: NETWORK_SEED});
        const {harnessed, client} = networkedEditorWorld(network);
        const resources = harnessed.world.resources;
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await framesPass(harnessed)).toBe(true);
        expect(resources.tryGet(NetworkClient)).toBe(client);
        await ask(harnessed, {op: "setMode", mode: "edit"});
        expect(resources.tryGet(NetworkClient)).toBe(client);
        expect(resources.tryGet(NetworkServer)).toBeUndefined();
        expect(resources.tryGet(NetworkStats)).toBeDefined();
    });
});
