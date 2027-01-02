import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {InteractionSpot} from "./interactionSpot";
import {Interactor} from "./interactor";

export const INTERACTION_SPOT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(InteractionSpot, "InteractionSpot").string("kind").string("action").string("tool").string("exceptTool").number("reachUnits")
        .category(ENGINE_COMPONENT_CATEGORIES.interaction).build(),
};

export const INTERACTOR_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(Interactor, "Interactor").string("inputAction").boolean("countsDepth").boolean("wasHeld").replicated()
        .category(ENGINE_COMPONENT_CATEGORIES.interaction).build(),
};
