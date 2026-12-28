import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {MenuCue} from "../../ui/gameMenu/menuCues";
import {NameMenuAction, NameMenuButton, NameMenuField, NameMenuLetters, NameMenuText, NameMenuTextRole} from "./nameMenuComponents";

export const NAME_MENU_BUTTON_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(NameMenuButton, "NameMenuButton").enum("action", NameMenuAction).enum("cue", MenuCue).string("character").category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const NAME_MENU_FIELD_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(NameMenuField, "NameMenuField").category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const NAME_MENU_TEXT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(NameMenuText, "NameMenuText").enum("role", NameMenuTextRole).category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};

export const NAME_MENU_LETTERS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(NameMenuLetters, "NameMenuLetters").prefab("letterPrefab").number("columnGap").string("space").string("delete").category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};
