import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema, resourceSchema} from "../scene/componentSchemaBuilder";
import type {IntegerFieldBuildOptions, NumberFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {NetworkConnection} from "./networkConnection";
import {NetworkSettings} from "./networkSettings";

const AT_LEAST_ONE: IntegerFieldBuildOptions = {min: 1};
const NON_NEGATIVE: NumberFieldBuildOptions = {min: 0};

export const NETWORK_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(NetworkSettings, "NetworkSettings").integer("maxMessageBytes", AT_LEAST_ONE)
        .number("pingIntervalMs", NON_NEGATIVE).number("timeoutMs", NON_NEGATIVE)
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const NETWORK_CONNECTION_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(NetworkConnection, "NetworkConnection").implied()
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};
