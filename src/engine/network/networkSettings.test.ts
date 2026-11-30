import {describe, expect, test} from "../testing/harness";
import {World} from "../core";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerSchemaEntries} from "../scene/schemaEntries";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {NetworkConnection} from "./networkConnection";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import {NetworkSettings, networkLinkSettingsOf} from "./networkSettings";
import {NETWORK_CONNECTION_SCHEMA_ENTRY, NETWORK_SETTINGS_SCHEMA_ENTRY} from "./schemas";

const TUNED_TIMEOUT_MS = 2500;

describe("NetworkSettings", () => {
    test("defaults to the link defaults, and a world without the resource uses them too", () => {
        expect(new NetworkSettings().linkSettings()).toEqual(DEFAULT_NETWORK_LINK_SETTINGS);
        expect(networkLinkSettingsOf(new World({platform: new MemoryPlatform()}))).toEqual(DEFAULT_NETWORK_LINK_SETTINGS);
    });

    test("a world's resource supplies the link settings", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.getOrCreate(NetworkSettings).timeoutMs = TUNED_TIMEOUT_MS;
        expect(networkLinkSettingsOf(world)).toEqual({...DEFAULT_NETWORK_LINK_SETTINGS, timeoutMs: TUNED_TIMEOUT_MS});
    });

    test("the settings resource saves its fields and the connection component is registered but never saved", () => {
        const registry = new ComponentSchemaRegistry();
        registerSchemaEntries(registry, [NETWORK_SETTINGS_SCHEMA_ENTRY, NETWORK_CONNECTION_SCHEMA_ENTRY]);
        expect(registry.resourceByName("NetworkSettings")?.fields.map(field => field.key)).toEqual(["maxMessageBytes", "pingIntervalMs", "timeoutMs"]);
        const connection = registry.byName("NetworkConnection");
        expect(connection?.ctor).toBe(NetworkConnection);
        expect(connection?.persistence).toBe("implied");
        expect(connection?.fields).toEqual([]);
    });
});
