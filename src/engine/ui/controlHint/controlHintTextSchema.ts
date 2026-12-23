import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {ControlHintText} from "./controlHintText";

export const CONTROL_HINT_TEXT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(ControlHintText, "ControlHintText").string("keys").string("pad").string("touch").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};
