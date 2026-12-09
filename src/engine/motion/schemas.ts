import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {AngularVelocity} from "./angularVelocity";
import {ExternallyMoved, MovedByGameCode, MovedOutsidePhysics} from "./externallyMoved";
import {Lifetime} from "./lifetime";
import {Velocity} from "./velocity";

export const VELOCITY_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(Velocity, "Velocity").number("xUnitsPerSecond").number("yUnitsPerSecond").number("zUnitsPerSecond")
        .category(ENGINE_COMPONENT_CATEGORIES.motion).build(),
};

export const ANGULAR_VELOCITY_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(AngularVelocity, "AngularVelocity").number("xRadiansPerSecond").number("yRadiansPerSecond").number("zRadiansPerSecond")
        .category(ENGINE_COMPONENT_CATEGORIES.motion).build(),
};

export const EXTERNALLY_MOVED_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(ExternallyMoved, "ExternallyMoved").implied().category(ENGINE_COMPONENT_CATEGORIES.motion).build(),
};

export const MOVED_OUTSIDE_PHYSICS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(MovedOutsidePhysics, "MovedOutsidePhysics").implied().category(ENGINE_COMPONENT_CATEGORIES.motion).build(),
};

export const MOVED_BY_GAME_CODE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(MovedByGameCode, "MovedByGameCode").category(ENGINE_COMPONENT_CATEGORIES.motion).build(),
};

export const LIFETIME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(Lifetime, "Lifetime").number("durationMs").number("remainingMs").category(ENGINE_COMPONENT_CATEGORIES.motion).build(),
};
