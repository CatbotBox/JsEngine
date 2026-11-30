import {describe, expect, test} from "../../engine/testing/harness";
import {World} from "../../engine/core/world";
import {NetworkClient, NetworkClientState} from "../../engine/network/networkClient";
import {MemoryFileSource, MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {installNetworkClient} from "./pageNetworkClient";
import {PageConnection} from "./worldWorkerPlatform";
import type {WorldWorkerScope} from "./worldWorkerPlatform";
import type {PageToWorldMessage} from "./worldWorkerProtocol";

type MessageListener = (event: {readonly data: unknown}) => void;

const INIT: PageToWorldMessage = {type: "init", surface: {kind: "cells", columns: 10, rows: 5}};

async function openPage(): Promise<PageConnection> {
    const listeners: MessageListener[] = [];
    const scope: WorldWorkerScope = {
        postMessage: () => undefined,
        addEventListener: (_type, listener) => listeners.push(listener),
    };
    const opening = PageConnection.open(scope, new MemoryFileSource());
    for (const listener of listeners) listener({data: INIT});
    return await opening;
}

describe("installNetworkClient (web worker)", () => {
    test("puts a disconnected NetworkClient on the world", async () => {
        const page = await openPage();
        const world = new World({platform: new MemoryPlatform()});
        installNetworkClient(world, page);
        expect(world.resources.get(NetworkClient).state).toBe(NetworkClientState.Disconnected);
    });
});
