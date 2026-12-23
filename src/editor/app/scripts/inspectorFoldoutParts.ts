import {EASE_CURVE_ASSET_TYPE_NAME} from "@jsengine/engine/animation";
import type {Component, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiInteractable, UiLayout, UiSize, UiText, UiTooltip} from "@jsengine/engine/ui";
import type {EditorComponentDescription, EditorFieldDescription, EditorFieldTypeDescription, EditorFieldValue} from "../../editorProtocol";
import type {SharedComponent} from "../../model/multiSelection";
import {toggleDrawer} from "./choiceDrawers";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {fieldDrawerFactoryOf} from "./fieldDrawers";
import {plainButton} from "./inspectorDrawer";
import {PREFAB_COLOR} from "./prefabColor";
import {noOutline} from "./windowBoxPaints";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";

export const NO_FIELDS_TEXT = "No fields";
export const NUMBER_DRAG_HINT = "Drag the number to change it (Shift faster, Alt finer)";

const ENABLED_FIELD_KEY = "enabled";
const COMPONENT_TOGGLE_NAME = "componentEnabled";

export function componentEnabledField(schema: EditorComponentDescription | undefined): EditorFieldDescription | undefined {
    return schema?.fields.find(field => field.key === ENABLED_FIELD_KEY && field.kind === "boolean");
}

const NO_SUFFIX = "";
const INFERRED_SUFFIX = " (inferred)";
const READ_ONLY_SUFFIX = " (read-only)";
const DISABLED = true;
const DRAGGED_KINDS: ReadonlySet<EditorFieldTypeDescription["kind"]> = new Set(["number", "integer", "vec2", "vec3", "rotation"]);

export interface FieldRowLabel {
    readonly text: string;
    readonly columns: number;
    readonly tooltip: string;
    readonly foreground?: TextColor;
}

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
    return [Object.assign(new UiText(), {text, foreground: PREFAB_COLOR})];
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

export function editableFieldTooltip(field: EditorFieldTypeDescription, name: string): string {
    return DRAGGED_KINDS.has(field.kind) ? `${name}\n${NUMBER_DRAG_HINT}` : name;
}

export function fieldRowLabelParts(field: EditorFieldTypeDescription, look: EditorAppLook, label: FieldRowLabel): readonly Component[] {
    const parts = [...fieldLabelParts(label.text, label.columns, label.foreground), Object.assign(new UiTooltip(), {text: label.tooltip})];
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
