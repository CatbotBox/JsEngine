import {describe, expect, test} from "../testing/harness";
import {World} from "../core";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerSchemaEntries} from "../scene/schemaEntries";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {Ghost, GhostMode, NO_PREFAB_SOURCE_PATH} from "./ghost";
import {NetworkConnection} from "./networkConnection";
import {NetworkId, NO_NETWORK_ID} from "./networkId";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import {DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS, DEFAULT_SNAPSHOTS_PER_SECOND, NetworkSettings, networkLinkSettingsOf} from "./networkSettings";
import {GHOST_SCHEMA_ENTRY, NETWORK_CONNECTION_SCHEMA_ENTRY, NETWORK_ID_SCHEMA_ENTRY, NETWORK_SETTINGS_SCHEMA_ENTRY} from "./schemas";

const TUNED_TIMEOUT_MS = 2500;
const EXPECTED_SNAPSHOTS_PER_SECOND = 20;
const EXPECTED_INTERPOLATION_DELAY_SNAPSHOTS = 2;

function networkRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerSchemaEntries(registry, [NETWORK_SETTINGS_SCHEMA_ENTRY, NETWORK_CONNECTION_SCHEMA_ENTRY, GHOST_SCHEMA_ENTRY, NETWORK_ID_SCHEMA_ENTRY]);
    return registry;
}

describe("NetworkSettings", () => {
    test("defaults to the link defaults, and a world without the resource uses them too", () => {
        expect(new NetworkSettings().linkSettings()).toEqual(DEFAULT_NETWORK_LINK_SETTINGS);
        expect(networkLinkSettingsOf(new World({platform: new MemoryPlatform()}))).toEqual(DEFAULT_NETWORK_LINK_SETTINGS);
    });

    test("defaults to 20 snapshots per second and an interpolation delay of 2 snapshots", () => {
        const settings = new NetworkSettings();
        expect(DEFAULT_SNAPSHOTS_PER_SECOND).toBe(EXPECTED_SNAPSHOTS_PER_SECOND);
        expect(DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS).toBe(EXPECTED_INTERPOLATION_DELAY_SNAPSHOTS);
        expect(settings.snapshotsPerSecond).toBe(EXPECTED_SNAPSHOTS_PER_SECOND);
        expect(settings.interpolationDelaySnapshots).toBe(EXPECTED_INTERPOLATION_DELAY_SNAPSHOTS);
    });

    test("a world's resource supplies the link settings", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.getOrCreate(NetworkSettings).timeoutMs = TUNED_TIMEOUT_MS;
        expect(networkLinkSettingsOf(world)).toEqual({...DEFAULT_NETWORK_LINK_SETTINGS, timeoutMs: TUNED_TIMEOUT_MS});
    });

    test("the settings resource saves its fields and the connection component is registered but never saved", () => {
        const registry = networkRegistry();
        expect(registry.resourceByName("NetworkSettings")?.fields.map(field => field.key))
            .toEqual(["maxMessageBytes", "pingIntervalMs", "timeoutMs", "snapshotsPerSecond", "interpolationDelaySnapshots"]);
        const connection = registry.byName("NetworkConnection");
        expect(connection?.ctor).toBe(NetworkConnection);
        expect(connection?.persistence).toBe("implied");
        expect(connection?.fields).toEqual([]);
    });

    test("Ghost saves its mode only, and NetworkId is registered but never saved", () => {
        const registry = networkRegistry();
        const ghost = registry.byName("Ghost");
        expect(ghost?.ctor).toBe(Ghost);
        expect(ghost?.persistence).toBe("fields");
        expect(ghost?.fields).toEqual([{key: "mode", kind: "enum", members: [{name: "Interpolated", value: GhostMode.Interpolated}]}]);
        const created = ghost!.create() as Ghost;
        expect(created.mode).toBe(GhostMode.Interpolated);
        expect(created.prefabSourcePath).toBe(NO_PREFAB_SOURCE_PATH);
        const networkId = registry.byName("NetworkId");
        expect(networkId?.ctor).toBe(NetworkId);
        expect(networkId?.persistence).toBe("implied");
        expect(networkId?.fields).toEqual([]);
        expect(new NetworkId().id).toBe(NO_NETWORK_ID);
    });
});
