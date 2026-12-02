import {describe, expect, test} from "../testing/harness";
import {NULL_ENTITY, World} from "../core";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerSchemaEntries} from "../scene/schemaEntries";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {DEFAULT_GHOST_IMPORTANCE, Ghost, GhostMode, NO_PREFAB_SOURCE_PATH} from "./ghost";
import {NetworkConnection} from "./networkConnection";
import {NetworkId, NO_NETWORK_ID} from "./networkId";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import {
    DEFAULT_CORRECTION_SMOOTHING_MS,
    DEFAULT_CORRECTION_SNAP_DISTANCE_UNITS,
    DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS,
    DEFAULT_POSITION_QUANTIZE_STEP,
    DEFAULT_PREDICTION_CORRECTION_SETTINGS,
    DEFAULT_SNAPSHOT_BANDWIDTH_SETTINGS,
    DEFAULT_SNAPSHOTS_PER_SECOND,
    NetworkSettings,
    networkLinkSettingsOf,
    positionQuantizeStepOf,
    predictionCorrectionSettingsOf,
} from "./networkSettings";
import {NetworkViewpoint} from "./networkViewpoint";
import {InterpolatedGhost} from "./interpolatedGhost";
import {PredictedGhost} from "./predictedGhost";
import {
    GHOST_SCHEMA_ENTRY,
    INTERPOLATED_GHOST_SCHEMA_ENTRY,
    NETWORK_CONNECTION_SCHEMA_ENTRY,
    NETWORK_ID_SCHEMA_ENTRY,
    NETWORK_SETTINGS_SCHEMA_ENTRY,
    NETWORK_VIEWPOINT_SCHEMA_ENTRY,
    PREDICTED_GHOST_SCHEMA_ENTRY,
} from "./schemas";

const TUNED_TIMEOUT_MS = 2500;
const NO_RADIUS = 0;
const NO_BUDGET = 0;
const EXPECTED_SNAPSHOTS_PER_SECOND = 20;
const EXPECTED_INTERPOLATION_DELAY_SNAPSHOTS = 2;
const EXACT_POSITIONS = 0;
const TUNED_POSITION_STEP = 0.03125;
const EXPECTED_CORRECTION_SMOOTHING_MS = 100;
const EXPECTED_CORRECTION_SNAP_DISTANCE_UNITS = 10;

function networkRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerSchemaEntries(registry, [
        NETWORK_SETTINGS_SCHEMA_ENTRY,
        NETWORK_CONNECTION_SCHEMA_ENTRY,
        GHOST_SCHEMA_ENTRY,
        NETWORK_ID_SCHEMA_ENTRY,
        NETWORK_VIEWPOINT_SCHEMA_ENTRY,
        INTERPOLATED_GHOST_SCHEMA_ENTRY,
        PREDICTED_GHOST_SCHEMA_ENTRY,
    ]);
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

    test("positionQuantizeStep defaults to 0, exact f32 positions, and a world without the resource uses that too", () => {
        expect(new NetworkSettings().positionQuantizeStep).toBe(EXACT_POSITIONS);
        expect(DEFAULT_POSITION_QUANTIZE_STEP).toBe(EXACT_POSITIONS);
        expect(positionQuantizeStepOf(undefined)).toBe(EXACT_POSITIONS);
        const settings = new NetworkSettings();
        settings.positionQuantizeStep = TUNED_POSITION_STEP;
        expect(positionQuantizeStepOf(settings)).toBe(TUNED_POSITION_STEP);
    });

    test("corrections blend out over 100 ms and snap beyond 10 units, and a world without the resource uses that too", () => {
        const settings = new NetworkSettings();
        expect([settings.correctionSmoothingMs, settings.correctionSnapDistanceUnits]).toEqual([EXPECTED_CORRECTION_SMOOTHING_MS, EXPECTED_CORRECTION_SNAP_DISTANCE_UNITS]);
        expect(DEFAULT_PREDICTION_CORRECTION_SETTINGS).toEqual({correctionSmoothingMs: DEFAULT_CORRECTION_SMOOTHING_MS, correctionSnapDistanceUnits: DEFAULT_CORRECTION_SNAP_DISTANCE_UNITS});
        expect(predictionCorrectionSettingsOf(new World({platform: new MemoryPlatform()}))).toBe(DEFAULT_PREDICTION_CORRECTION_SETTINGS);
    });

    test("relevancy and the snapshot budget default to off: no radius, every ghost relevant, no budget beyond the message cap", () => {
        const settings = new NetworkSettings();
        expect(settings.relevancyRadiusUnits).toBe(NO_RADIUS);
        expect(settings.snapshotBudgetBytes).toBe(NO_BUDGET);
        expect(DEFAULT_SNAPSHOT_BANDWIDTH_SETTINGS).toEqual({relevancyRadiusUnits: NO_RADIUS, snapshotBudgetBytes: NO_BUDGET});
    });

    test("a world's resource supplies the link settings", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.getOrCreate(NetworkSettings).timeoutMs = TUNED_TIMEOUT_MS;
        expect(networkLinkSettingsOf(world)).toEqual({...DEFAULT_NETWORK_LINK_SETTINGS, timeoutMs: TUNED_TIMEOUT_MS});
    });

    test("the settings resource saves its fields and the connection component is registered but never saved", () => {
        const registry = networkRegistry();
        expect(registry.resourceByName("NetworkSettings")?.fields.map(field => field.key))
            .toEqual([
                "maxMessageBytes",
                "pingIntervalMs",
                "timeoutMs",
                "snapshotsPerSecond",
                "interpolationDelaySnapshots",
                "positionQuantizeStep",
                "relevancyRadiusUnits",
                "snapshotBudgetBytes",
                "correctionSmoothingMs",
                "correctionSnapDistanceUnits",
            ]);
        const connection = registry.byName("NetworkConnection");
        expect(connection?.ctor).toBe(NetworkConnection);
        expect(connection?.persistence).toBe("implied");
        expect(connection?.fields).toEqual([]);
    });

    test("Ghost saves its mode, importance and alwaysRelevant, NetworkId and NetworkViewpoint are registered but never saved", () => {
        const registry = networkRegistry();
        const ghost = registry.byName("Ghost");
        expect(ghost?.ctor).toBe(Ghost);
        expect(ghost?.persistence).toBe("fields");
        expect(ghost?.fields).toEqual([
            {key: "mode", kind: "enum", members: [{name: "Interpolated", value: GhostMode.Interpolated}, {name: "OwnerPredicted", value: GhostMode.OwnerPredicted}]},
            {key: "importance", kind: "number", options: {min: 0}},
            {key: "alwaysRelevant", kind: "boolean"},
        ]);
        const created = ghost!.create() as Ghost;
        expect(created.mode).toBe(GhostMode.Interpolated);
        expect(created.importance).toBe(DEFAULT_GHOST_IMPORTANCE);
        expect(created.alwaysRelevant).toBe(false);
        expect(created.prefabSourcePath).toBe(NO_PREFAB_SOURCE_PATH);
        const viewpoint = registry.byName("NetworkViewpoint");
        expect(viewpoint?.ctor).toBe(NetworkViewpoint);
        expect(viewpoint?.persistence).toBe("implied");
        expect(viewpoint?.fields).toEqual([]);
        expect(new NetworkViewpoint().entity).toBe(NULL_ENTITY);
        const networkId = registry.byName("NetworkId");
        expect(networkId?.ctor).toBe(NetworkId);
        expect(networkId?.persistence).toBe("implied");
        expect(networkId?.fields).toEqual([]);
        expect(new NetworkId().id).toBe(NO_NETWORK_ID);
    });

    test("the client's InterpolatedGhost and PredictedGhost tags are registered but never saved", () => {
        const registry = networkRegistry();
        const interpolated = registry.byName("InterpolatedGhost"), predicted = registry.byName("PredictedGhost");
        expect([interpolated?.ctor, interpolated?.persistence, interpolated?.fields]).toEqual([InterpolatedGhost, "implied", []]);
        expect([predicted?.ctor, predicted?.persistence, predicted?.fields]).toEqual([PredictedGhost, "implied", []]);
    });
});
