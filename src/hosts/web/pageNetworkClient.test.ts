import {describe, expect, test} from "../../engine/testing/harness";
import {createSystems, NetworkRoles, World} from "../../engine/core";
import {NetworkClient, NetworkClientState} from "../../engine/network/networkClient";
import {NETWORK_SYSTEMS} from "../../engine/network/networkSystems";
import type {NetworkClientTransport} from "../../engine/network/networkTransport";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {installNetworkClient} from "./pageNetworkClient";

const JOIN_URL = "ws://localhost:7777";

describe("installNetworkClient (web worker)", () => {
    function installed(query: string): {readonly state: NetworkClientState, readonly urls: string[]} {
        const platform = new MemoryPlatform(), world = new World({platform}), urls: string[] = [];
        const transport: NetworkClientTransport = {connect: url => (urls.push(url), {send: () => undefined, close: () => undefined})};
        installNetworkClient(world, {platform, query}, transport);
        createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Client);
        world.step();
        return {state: world.resources.get(NetworkClient).state, urls};
    }

    test("connects to the server the page's join parameter names, and to none without one", () => {
        expect(installed("?backend=cells")).toEqual({state: NetworkClientState.Disconnected, urls: []});
        expect(installed(`?backend=cells&join=${encodeURIComponent(JOIN_URL)}`)).toEqual({state: NetworkClientState.Connecting, urls: [JOIN_URL]});
    });

    test("an invalid join URL is logged as an error and the client stays disconnected", async () => {
        for (const url of ["http://localhost:7777", "localhost:7777", ""]) {
            const {errors} = await capturedConsole(() => {
                expect(installed(`?join=${encodeURIComponent(url)}`)).toEqual({state: NetworkClientState.Disconnected, urls: []});
            });
            expect([errors.length, errors[0].includes(JSON.stringify(url))]).toEqual([1, true]);
        }
    });
});
