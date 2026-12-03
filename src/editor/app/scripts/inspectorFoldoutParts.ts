import type {Component, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiLayout, UiSize, UiText} from "@jsengine/engine/ui";
import type {EditorComponentDescription, EditorFieldDescription, EditorFieldTypeDescription, EditorFieldValue} from "../../editorProtocol";
import type {SharedComponent} from "../../model/multiSelection";
import {toggleDrawer} from "./choiceDrawers";
import {editorAppLookOf} from "./editorAppLook";
import {plainButton} from "./inspectorDrawer";
import {noOutline} from "./windowBoxPaints";
import {PREFAB_OVERRIDE_COLOR} from "./inspectorOverrideMarks";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";

export const NO_FIELDS_TEXT = "No fields";

export const LABEL_COLUMNS = 12;
const ROW_GAP = 1;
const ENABLED_FIELD_KEY = "enabled";
const COMPONENT_TOGGLE_NAME = "componentEnabled";

export function componentEnabledField(schema: EditorComponentDescription | undefined): EditorFieldDescription | undefined {
    return schema?.fields.find(field => field.key === ENABLED_FIELD_KEY && field.kind === "boolean");
}

export function foldoutLabelOf(component: SharedComponent, editable: boolean): string {
    return `${component.typeName}${component.inferred ? " (inferred)" : ""}${editable ? "" : " (read-only)"}`;
}

export function fieldLabelParts(text: string, columns: number = LABEL_COLUMNS, foreground: TextColor = TextColor.DEFAULT): readonly Component[] {
    return [Object.assign(new UiText(), {text, overflow: "ellipsis", foreground}), Object.assign(new UiSize(), {widthMode: "fixed", width: columns})];
}

export function overrideMarkerParts(text: string): readonly Component[] {
    return [Object.assign(new UiText(), {text, foreground: PREFAB_OVERRIDE_COLOR})];
}

export function rowLayout(): UiLayout {
    return Object.assign(new UiLayout(), {direction: "row", gap: ROW_GAP});
}

export function isFoldoutField(field: EditorFieldTypeDescription): boolean {
    return field.kind === "list" || field.kind === "struct";
}

export function fieldRowLayout(field: EditorFieldTypeDescription): UiLayout {
    return isFoldoutField(field) ? Object.assign(new UiLayout(), {direction: "column"}) : rowLayout();
}

export function menuButtonParts(world: World): readonly Component[] {
    return [plainButton(), Object.assign(new UiText(), {text: editorAppLookOf(world).glyphs.componentMenu}), noOutline()];
}

export function componentToggleDrawer(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    return toggleDrawer(context, values, COMPONENT_TOGGLE_NAME);
}
