import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema, resourceSchema} from "../scene/componentSchemaBuilder";
import type {IntegerFieldBuildOptions, NumberFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {ActionInput} from "./actionInput";
import {Ghost, GhostMode} from "./ghost";
import {GhostOwner} from "./ghostOwner";
import {GhostTeleport} from "./ghostTeleport";
import {InterpolatedGhost} from "./interpolatedGhost";
import {LagCompensated} from "./lagCompensated";
import {NetworkConnection} from "./networkConnection";
import {NetworkId} from "./networkId";
import {NetworkSettings} from "./networkSettings";
import {NetworkViewpoint} from "./networkViewpoint";
import {PredictedGhost} from "./predictedGhost";

const AT_LEAST_ONE: IntegerFieldBuildOptions = {min: 1};
const NON_NEGATIVE_INTEGER: IntegerFieldBuildOptions = {min: 0};
const NON_NEGATIVE: NumberFieldBuildOptions = {min: 0};

export const NETWORK_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(NetworkSettings, "NetworkSettings").integer("maxMessageBytes", AT_LEAST_ONE)
        .integer("maxClientBytesPerSecond", AT_LEAST_ONE).integer("maxClientMessagesPerSecond", AT_LEAST_ONE)
        .integer("maxConnections", NON_NEGATIVE_INTEGER).integer("maxConnectionsPerAddress", NON_NEGATIVE_INTEGER)
        .integer("maxJoining", NON_NEGATIVE_INTEGER).number("joinTimeoutMs", NON_NEGATIVE)
        .number("pingIntervalMs", NON_NEGATIVE).number("timeoutMs", NON_NEGATIVE)
        .integer("snapshotsPerSecond", AT_LEAST_ONE).number("interpolationDelaySnapshots", NON_NEGATIVE)
        .number("positionQuantizeStep", NON_NEGATIVE).number("relevancyRadiusUnits", NON_NEGATIVE)
        .integer("snapshotBudgetBytes", NON_NEGATIVE_INTEGER)
        .number("correctionSmoothingMs", NON_NEGATIVE).number("correctionSnapDistanceUnits", NON_NEGATIVE)
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const NETWORK_CONNECTION_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(NetworkConnection, "NetworkConnection").implied()
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const GHOST_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(Ghost, "Ghost").enum("mode", GhostMode).number("importance", NON_NEGATIVE)
        .boolean("alwaysRelevant")
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const NETWORK_ID_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(NetworkId, "NetworkId").implied()
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const GHOST_OWNER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(GhostOwner, "GhostOwner").integer("connectionId", NON_NEGATIVE_INTEGER).replicated()
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const GHOST_TELEPORT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(GhostTeleport, "GhostTeleport").integer("count", NON_NEGATIVE_INTEGER).replicated()
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const LAG_COMPENSATED_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(LagCompensated, "LagCompensated").category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const ACTION_INPUT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(ActionInput, "ActionInput").presenceOnly()
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const INTERPOLATED_GHOST_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(InterpolatedGhost, "InterpolatedGhost").implied()
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const PREDICTED_GHOST_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(PredictedGhost, "PredictedGhost").implied()
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const NETWORK_VIEWPOINT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(NetworkViewpoint, "NetworkViewpoint").implied()
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};
