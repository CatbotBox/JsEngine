import {expect, test} from "../testing/harness";
import {World} from "../core";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import {clientReceiveLimitsOf, networkLinkSettingsOf, NetworkSettings} from "./networkSettings";
import {DEFAULT_CLIENT_RECEIVE_LIMITS} from "./receiveAllowance";

const TUNED_TIMEOUT_MS = 2500;
const TUNED_CLIENT_BYTES = 1_000_000;
const TUNED_CLIENT_MESSAGES = 5000;

test("a world's NetworkSettings supply its link settings, and a world without them uses the link defaults", () => {
    const world = new World({platform: new MemoryPlatform()});
    expect(networkLinkSettingsOf(world)).toEqual(DEFAULT_NETWORK_LINK_SETTINGS);
    world.resources.getOrCreate(NetworkSettings).timeoutMs = TUNED_TIMEOUT_MS;
    expect(networkLinkSettingsOf(world)).toEqual({...DEFAULT_NETWORK_LINK_SETTINGS, timeoutMs: TUNED_TIMEOUT_MS});
});

test("a world's NetworkSettings say how much its server takes from one client", () => {
    const world = new World({platform: new MemoryPlatform()});
    expect(clientReceiveLimitsOf(world)).toEqual(DEFAULT_CLIENT_RECEIVE_LIMITS);
    const settings = world.resources.getOrCreate(NetworkSettings);
    expect(clientReceiveLimitsOf(world)).toEqual(DEFAULT_CLIENT_RECEIVE_LIMITS);
    settings.maxClientBytesPerSecond = TUNED_CLIENT_BYTES;
    settings.maxClientMessagesPerSecond = TUNED_CLIENT_MESSAGES;
    expect(clientReceiveLimitsOf(world)).toEqual({bytesPerSecond: TUNED_CLIENT_BYTES, messagesPerSecond: TUNED_CLIENT_MESSAGES});
});

test("what a session gives an entity is never saved with a scene", () => {
    const registry = engineRegistry();
    for (const name of ["NetworkConnection", "NetworkId", "NetworkViewpoint", "InterpolatedGhost", "PredictedGhost"]) expect(registry.byName(name)?.persistence).toBe("implied");
});
