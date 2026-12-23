import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {MenuCue} from "../../ui/gameMenu/menuCues";
import {CoopMenuAction, CoopMenuAddress, CoopMenuButton, CoopMenuPanel, CoopMenuPlace, CoopMenuText, CoopMenuTextRole, CoopMenuView} from "./coopMenuComponents";

export const COOP_MENU_PLACE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(CoopMenuPlace, "CoopMenuPlace").prefab("prefab").category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const COOP_MENU_PANEL_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(CoopMenuPanel, "CoopMenuPanel").enum("view", CoopMenuView).category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const COOP_MENU_TEXT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(CoopMenuText, "CoopMenuText").enum("role", CoopMenuTextRole).category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const COOP_MENU_ADDRESS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(CoopMenuAddress, "CoopMenuAddress").category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const COOP_MENU_BUTTON_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(CoopMenuButton, "CoopMenuButton").enum("action", CoopMenuAction).enum("cue", MenuCue).string("hostedMode").string("hostInput").category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};
