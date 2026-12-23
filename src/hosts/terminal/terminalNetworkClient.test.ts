import {describe, expect, test} from "../../engine/testing/harness";
import {createSystems, NetworkRoles, World} from "../../engine/core";
import {NetworkClientState} from "../../engine/network/networkClient";
import {NETWORK_SYSTEMS} from "../../engine/network/networkSystems";
import type {NetworkClientTransport} from "../../engine/network/networkTransport";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {installNetworkClient, joinUrlFromArguments} from "./terminalNetworkClient";

const RUNTIME_ARGUMENTS = ["bun", "main.terminal.ts"];
const JOIN_URL = "ws://localhost:7777";
const OTHER_JOIN_URL = "wss://example.test:9000";

describe("installNetworkClient (terminal)", () => {
    test("reads --join <url> and --join=<url> after the runtime's own arguments, the last one winning", () => {
        expect(joinUrlFromArguments(RUNTIME_ARGUMENTS)).toBeUndefined();
        expect(joinUrlFromArguments([...RUNTIME_ARGUMENTS, "--join", JOIN_URL])).toBe(JOIN_URL);
        expect(joinUrlFromArguments([...RUNTIME_ARGUMENTS, `--join=${JOIN_URL}`])).toBe(JOIN_URL);
        expect(joinUrlFromArguments([...RUNTIME_ARGUMENTS, "--join", JOIN_URL, `--join=${OTHER_JOIN_URL}`])).toBe(OTHER_JOIN_URL);
        expect(joinUrlFromArguments(["--join", JOIN_URL])).toBeUndefined();
        expect(joinUrlFromArguments([...RUNTIME_ARGUMENTS, "--join"])).toBe("");
    });

    test("connects only to the server --join names, and logs a --join without a URL as an error", async () => {
        const urls: string[] = [], transport: NetworkClientTransport = {connect: url => (urls.push(url), {send: () => undefined, close: () => undefined})};
        const stateAfter = (...userArguments: string[]) => {
            const world = new World({platform: new MemoryPlatform()}), client = installNetworkClient(world, [...RUNTIME_ARGUMENTS, ...userArguments], transport);
            createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Client);
            world.step();
            return client.state;
        };
        const {errors} = await capturedConsole(() => {
            expect([stateAfter(), stateAfter("--join", JOIN_URL), stateAfter("--join")]).toEqual([NetworkClientState.Disconnected, NetworkClientState.Connecting, NetworkClientState.Disconnected]);
        });
        expect([urls, errors.length]).toEqual([[JOIN_URL], 1]);
    });
});
