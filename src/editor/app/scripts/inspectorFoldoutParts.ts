import {EASE_CURVE_ASSET_TYPE_NAME} from "@jsengine/engine/animation";
import type {Component, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiInteractable, UiLayout, UiSize, UiText} from "@jsengine/engine/ui";
import type {EditorComponentDescription, EditorFieldDescription, EditorFieldTypeDescription, EditorFieldValue} from "../../editorProtocol";
import type {SharedComponent} from "../../model/multiSelection";
import {toggleDrawer} from "./choiceDrawers";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {fieldDrawerFactoryOf} from "./fieldDrawers";
import {plainButton} from "./inspectorDrawer";
import {noOutline} from "./windowBoxPaints";
import {PREFAB_OVERRIDE_COLOR} from "./inspectorOverrideMarks";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";

export const NO_FIELDS_TEXT = "No fields";

const ENABLED_FIELD_KEY = "enabled";
const COMPONENT_TOGGLE_NAME = "componentEnabled";

export function componentEnabledField(schema: EditorComponentDescription | undefined): EditorFieldDescription | undefined {
    return schema?.fields.find(field => field.key === ENABLED_FIELD_KEY && field.kind === "boolean");
}

const NO_SUFFIX = "";
const INFERRED_SUFFIX = " (inferred)";
const READ_ONLY_SUFFIX = " (read-only)";
const DISABLED = true;

export function foldoutLabelOf(component: SharedComponent, editable: boolean, look: EditorAppLook): string {
    const readOnly = editable || look.readOnlyBadgeOrNone !== undefined ? NO_SUFFIX : READ_ONLY_SUFFIX;
    const inferred = component.inferred && look.inferredBadgeOrNone === undefined ? INFERRED_SUFFIX : NO_SUFFIX;
    return `${component.typeName}${inferred}${readOnly}`;
}

export function disabledMenuButtonParts(world: World): readonly Component[] {
    return [...menuButtonParts(world), Object.assign(new UiInteractable(), {disabled: DISABLED})];
}

export function fieldLabelParts(text: string, columns: number, foreground: TextColor = TextColor.DEFAULT): readonly Component[] {
    return [Object.assign(new UiText(), {text, overflow: "ellipsis", foreground}), Object.assign(new UiSize(), {widthMode: "fixed", width: columns})];
}

export function overrideMarkerParts(text: string): readonly Component[] {
    return [Object.assign(new UiText(), {text, foreground: PREFAB_OVERRIDE_COLOR})];
}

export function rowLayout(look: EditorAppLook): UiLayout {
    return Object.assign(new UiLayout(), {direction: "row", gap: look.inspector.columnGap, align: look.inspector.rowAlign});
}

function isFoldoutField(field: EditorFieldTypeDescription): boolean {
    return field.kind === "list" || field.kind === "struct";
}

function isCurveField(field: EditorFieldTypeDescription): boolean {
    return field.kind === "asset" && field.assetType === EASE_CURVE_ASSET_TYPE_NAME;
}

export function fieldRowLabelParts(field: EditorFieldTypeDescription, look: EditorAppLook, text: string, columns: number, foreground?: TextColor): readonly Component[] {
    const parts = fieldLabelParts(text, columns, foreground);
    return isCurveField(field) ? [...parts, Object.assign(new UiLayout(), {paddingTop: look.fieldPaddingY})] : parts;
}

export function fieldRowLayout(world: World, field: EditorFieldTypeDescription): UiLayout {
    const look = editorAppLookOf(world);
    if (fieldDrawerFactoryOf(world, field) !== undefined) return rowLayout(look);
    if (isCurveField(field)) return Object.assign(rowLayout(look), {align: "start"});
    const listBeside = field.kind === "list" && look.listAddTextOrNone !== undefined;
    return isFoldoutField(field) && !listBeside ? Object.assign(new UiLayout(), {direction: "column"}) : rowLayout(look);
}

export function menuButtonParts(world: World): readonly Component[] {
    return [plainButton(), Object.assign(new UiText(), {text: editorAppLookOf(world).glyphs.componentMenu}), noOutline()];
}

export function componentToggleDrawer(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    return toggleDrawer(context, values, COMPONENT_TOGGLE_NAME);
}
