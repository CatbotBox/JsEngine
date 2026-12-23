import {describe, expect, test} from "../../engine/testing/harness";
import {createSystems, NetworkRoles, World} from "../../engine/core";
import {NetworkClient, NetworkClientState} from "../../engine/network/networkClient";
import {NETWORK_SYSTEMS} from "../../engine/network/networkSystems";
import {consoleMessagesDuring} from "../../engine/testing/consoleCapture";
import {MemoryFileSource, MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {NETWORK_SESSION_STEP_MS, NetworkSessions} from "../../engine/testing/networkSessions";
import {RoutedClientTransport} from "../../engine/testing/routedClientTransport";
import {installNetworkClient} from "./pageNetworkClient";
import type {NetworkClientPage} from "./pageNetworkClient";
import {PageConnection} from "./worldWorkerPlatform";
import type {WorldWorkerScope} from "./worldWorkerPlatform";
import type {PageToWorldMessage} from "./worldWorkerProtocol";

type MessageListener = (event: {readonly data: unknown}) => void;

const INIT: PageToWorldMessage = {type: "init", surface: {kind: "cells", columns: 10, rows: 5}};
const JOIN_URL = "ws://localhost:7777";
const HANDSHAKE_STEPS = 10;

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

class FakePage implements NetworkClientPage {
    public readonly platform = new MemoryPlatform();

    public constructor(public readonly query: string) {
    }
}

describe("installNetworkClient (web worker)", () => {
    test("puts a disconnected NetworkClient on the world when the page has no join parameter", async () => {
        const page = await openPage();
        const world = new World({platform: new MemoryPlatform()});
        installNetworkClient(world, page);
        expect(world.resources.get(NetworkClient).state).toBe(NetworkClientState.Disconnected);
    });

    test("connects to the server the page's join parameter names", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const world = sessions.app.createWorld();
        createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Client);
        const transport = new RoutedClientTransport(sessions.network.clientTransport, server.url);
        const page = new FakePage(`?backend=cells&join=${encodeURIComponent(JOIN_URL)}`);
        const client = installNetworkClient(world, page, transport);
        expect(client.state).toBe(NetworkClientState.Connecting);
        for (let step = 0; step < HANDSHAKE_STEPS; step++) {
            sessions.run(NETWORK_SESSION_STEP_MS);
            world.step();
        }
        expect(transport.requestedUrls).toEqual([JOIN_URL]);
        expect(client.state).toBe(NetworkClientState.Connected);
    });

    test("an invalid join URL is logged as an error and the client stays disconnected", () => {
        for (const url of ["http://localhost:7777", "localhost:7777", ""]) {
            const page = new FakePage(`?join=${encodeURIComponent(url)}`);
            const world = new World({platform: page.platform});
            let client: NetworkClient | undefined;
            const errors = consoleMessagesDuring("error", () => {
                client = installNetworkClient(world, page);
            });
            expect(client!.state).toBe(NetworkClientState.Disconnected);
            expect(errors.length).toBe(1);
            expect(errors[0].includes(JSON.stringify(url))).toBe(true);
        }
    });
});
