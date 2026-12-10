import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {resourceSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {UiScreenFit} from "./uiScreenFit";

const MIN_REFERENCE_UNITS = 1;
const MIN_UI_SCALE_STEP = 0.05;

export const UI_SCREEN_FIT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiScreenFit, "UiScreenFit")
        .number("referenceColumns", {min: MIN_REFERENCE_UNITS}).number("referenceRows", {min: MIN_REFERENCE_UNITS})
        .number("scaleStep", {min: MIN_UI_SCALE_STEP})
        .number("minLayoutColumns", {min: MIN_REFERENCE_UNITS}).number("minLayoutRows", {min: MIN_REFERENCE_UNITS})
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};
