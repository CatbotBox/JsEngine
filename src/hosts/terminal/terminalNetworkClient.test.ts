import {describe, expect, test} from "../../engine/testing/harness";
import {World} from "../../engine/core/world";
import {NetworkClient, NetworkClientState} from "../../engine/network/networkClient";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {installNetworkClient} from "./terminalNetworkClient";

describe("installNetworkClient (terminal)", () => {
    test("puts a disconnected NetworkClient on the world", () => {
        const world = new World({platform: new MemoryPlatform()});
        installNetworkClient(world);
        expect(world.resources.get(NetworkClient).state).toBe(NetworkClientState.Disconnected);
    });
});
