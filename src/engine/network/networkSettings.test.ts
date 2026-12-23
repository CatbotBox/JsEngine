import {expect, test} from "../testing/harness";
import {World} from "../core";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import {networkLinkSettingsOf, NetworkSettings} from "./networkSettings";

const TUNED_TIMEOUT_MS = 2500;

test("a world's NetworkSettings supply its link settings, and a world without them uses the link defaults", () => {
    const world = new World({platform: new MemoryPlatform()});
    expect(networkLinkSettingsOf(world)).toEqual(DEFAULT_NETWORK_LINK_SETTINGS);
    world.resources.getOrCreate(NetworkSettings).timeoutMs = TUNED_TIMEOUT_MS;
    expect(networkLinkSettingsOf(world)).toEqual({...DEFAULT_NETWORK_LINK_SETTINGS, timeoutMs: TUNED_TIMEOUT_MS});
});

test("what a session gives an entity is never saved with a scene", () => {
    const registry = engineRegistry();
    for (const name of ["NetworkConnection", "NetworkId", "NetworkViewpoint", "InterpolatedGhost", "PredictedGhost"]) expect(registry.byName(name)?.persistence).toBe("implied");
});
