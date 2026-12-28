import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {OpenGameMenu} from "./openGameMenu";

export const OPEN_GAME_MENU_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(OpenGameMenu, "OpenGameMenu").entity("covered").entity("returnFocus").category(ENGINE_COMPONENT_CATEGORIES.scene).build(),
};
