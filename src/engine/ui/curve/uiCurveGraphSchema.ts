import {EASE_CURVE_ASSET_TYPE_NAME} from "../../animation/easeCurveAssetType";
import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema} from "../../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {UiCurveGraph} from "./uiCurveGraph";
import {UiCurveGraphState} from "./uiCurveGraphState";

export const UI_CURVE_GRAPH_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiCurveGraph, "UiCurveGraph").asset("curve", EASE_CURVE_ASSET_TYPE_NAME)
        .textColor("curveColor").textColor("disabledColor").textColor("guideColor").textColor("keyColor").textColor("selectedKeyColor").textColor("handleColor")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_CURVE_GRAPH_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiCurveGraphState, "UiCurveGraphState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};
