import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {NetworkTileMap} from "./networkTileMap";

const NON_NEGATIVE = {min: 0};
const AT_LEAST_ONE = {min: 1};

export const NETWORK_TILE_MAP_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(NetworkTileMap, "NetworkTileMap").integer("mapId", NON_NEGATIVE).number("radiusUnits", AT_LEAST_ONE).integer("bytesPerSnapshot", AT_LEAST_ONE)
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};
