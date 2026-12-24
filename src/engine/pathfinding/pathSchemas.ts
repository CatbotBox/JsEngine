import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {PathColliders} from "./pathColliders";
import {PathFollower} from "./pathFollower";
import {PathGrid} from "./pathGrid";
import {PathTiles} from "./pathTiles";

const NON_NEGATIVE = {min: 0};
const AT_LEAST_ONE = {min: 1};
const SMALLEST_CELL = {min: 0.01};

export const PATH_GRID_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(PathGrid, "PathGrid").number("cellUnits", SMALLEST_CELL).integer("cellsPerStep", AT_LEAST_ONE).category(ENGINE_COMPONENT_CATEGORIES.motion).build(),
};

export const PATH_TILES_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(PathTiles, "PathTiles").category(ENGINE_COMPONENT_CATEGORIES.motion).build(),
};

export const PATH_COLLIDERS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(PathColliders, "PathColliders").number("widthUnits", NON_NEGATIVE).number("heightUnits", NON_NEGATIVE)
        .category(ENGINE_COMPONENT_CATEGORIES.motion).build(),
};

export const PATH_FOLLOWER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(PathFollower, "PathFollower").number("radiusUnits", NON_NEGATIVE).number("speedUnitsPerSecond", NON_NEGATIVE)
        .category(ENGINE_COMPONENT_CATEGORIES.motion).build(),
};
