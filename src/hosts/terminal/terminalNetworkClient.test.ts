import {describe, expect, test} from "../../engine/testing/harness";
import {createSystems, NetworkRoles, World} from "../../engine/core";
import {NetworkClient, NetworkClientState} from "../../engine/network/networkClient";
import {NETWORK_SYSTEMS} from "../../engine/network/networkSystems";
import {consoleMessagesDuring} from "../../engine/testing/consoleCapture";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {NETWORK_SESSION_STEP_MS, NetworkSessions} from "../../engine/testing/networkSessions";
import {RoutedClientTransport} from "../../engine/testing/routedClientTransport";
import {installNetworkClient, joinUrlFromArguments} from "./terminalNetworkClient";

const RUNTIME_ARGUMENTS = ["bun", "main.terminal.ts"];
const JOIN_URL = "ws://localhost:7777";
const OTHER_JOIN_URL = "wss://example.test:9000";
const HANDSHAKE_STEPS = 10;

describe("joinUrlFromArguments", () => {
    test("reads --join <url> and --join=<url> after the runtime's own arguments, the last one winning", () => {
        expect(joinUrlFromArguments(RUNTIME_ARGUMENTS)).toBeUndefined();
        expect(joinUrlFromArguments([...RUNTIME_ARGUMENTS, "--join", JOIN_URL])).toBe(JOIN_URL);
        expect(joinUrlFromArguments([...RUNTIME_ARGUMENTS, `--join=${JOIN_URL}`])).toBe(JOIN_URL);
        expect(joinUrlFromArguments([...RUNTIME_ARGUMENTS, "--join", JOIN_URL, `--join=${OTHER_JOIN_URL}`])).toBe(OTHER_JOIN_URL);
        expect(joinUrlFromArguments(["--join", JOIN_URL])).toBeUndefined();
        expect(joinUrlFromArguments([...RUNTIME_ARGUMENTS, "--join"])).toBe("");
    });
});

describe("installNetworkClient (terminal)", () => {
    test("puts a disconnected NetworkClient on the world without --join", () => {
        const world = new World({platform: new MemoryPlatform()});
        installNetworkClient(world, RUNTIME_ARGUMENTS);
        expect(world.resources.get(NetworkClient).state).toBe(NetworkClientState.Disconnected);
    });

    test("connects to the server --join names", () => {
        const sessions = new NetworkSessions();
        const server = sessions.serverWorld();
        const world = sessions.app.createWorld();
        createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Client);
        const transport = new RoutedClientTransport(sessions.network.clientTransport, server.url);
        const client = installNetworkClient(world, [...RUNTIME_ARGUMENTS, "--join", JOIN_URL], transport);
        for (let step = 0; step < HANDSHAKE_STEPS; step++) {
            sessions.run(NETWORK_SESSION_STEP_MS);
            world.step();
        }
        expect(transport.requestedUrls).toEqual([JOIN_URL]);
        expect(client.state).toBe(NetworkClientState.Connected);
    });

    test("an invalid --join URL is logged as an error and the client stays disconnected", () => {
        for (const url of ["http://localhost:7777", "localhost:7777", ""]) {
            const world = new World({platform: new MemoryPlatform()});
            let client: NetworkClient | undefined;
            const errors = consoleMessagesDuring("error", () => {
                client = installNetworkClient(world, [...RUNTIME_ARGUMENTS, `--join=${url}`]);
            });
            expect(client!.state).toBe(NetworkClientState.Disconnected);
            expect(errors.length).toBe(1);
            expect(errors[0].includes(JSON.stringify(url))).toBe(true);
        }
    });
});
