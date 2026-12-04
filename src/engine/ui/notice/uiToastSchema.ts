import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema, resourceSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {UI_BORDER_STYLES} from "../layout/flexStyle";
import {UiToast, UiToastStack} from "./uiToast";
import {UI_TOAST_THEME_RESOURCE_NAME, UiToastTheme} from "./uiToastTheme";

export const UI_TOAST_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiToast, "UiToast").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TOAST_STACK_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiToastStack, "UiToastStack").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_TOAST_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiToastTheme, UI_TOAST_THEME_RESOURCE_NAME).textColor("background").textColor("foreground").enum("border", UI_BORDER_STYLES)
        .textColor("borderColor").number("paddingX").number("marginX").number("marginY").number("gap").number("maxWidth").integer("maxLines")
        .integer("maxVisible").number("durationMs").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};
