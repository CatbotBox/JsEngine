import type {Component, Entity, World} from "@jsengine/engine/core";
import {textLines, UiLayout, UiSize, UiTextField} from "@jsengine/engine/ui";
import {UiTextArea} from "@jsengine/engine/ui/textArea";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {fieldBox, fillWidth, widgetOf} from "./inspectorDrawer";

const MIN_TEXT_AREA_ROWS = 2;
const MAX_TEXT_AREA_ROWS = 12;
const VERTICAL_PADDING_EDGES = 2;

export interface ShownText {
    readonly text: string;
    readonly placeholder: string;
}

export function textAreaRows(text: string): number {
    return Math.max(MIN_TEXT_AREA_ROWS, Math.min(MAX_TEXT_AREA_ROWS, textLines(text).length));
}

function textAreaHeight(text: string, look: EditorAppLook): number {
    return textAreaRows(text) + look.fieldPaddingY * VERTICAL_PADDING_EDGES;
}

export function textAreaParts(world: World, {text, placeholder}: ShownText): readonly Component[] {
    const look = editorAppLookOf(world);
    const padding = Object.assign(new UiLayout(), {paddingLeft: look.fieldPaddingX, paddingRight: look.fieldPaddingX, paddingTop: look.fieldPaddingY, paddingBottom: look.fieldPaddingY});
    const size = Object.assign(fillWidth(), {heightMode: "fixed", height: textAreaHeight(text, look)});
    return [new UiTextArea(), Object.assign(new UiTextField(), {text, placeholder, selectOnFocus: false}), padding, size, fieldBox(world)];
}

export function showTextArea(world: World, area: Entity, {text, placeholder}: ShownText): boolean {
    const field = widgetOf(world, area, UiTextField), size = widgetOf(world, area, UiSize);
    if (field === undefined || size === undefined) return false;
    field.text = text;
    field.placeholder = placeholder;
    size.height = textAreaHeight(text, editorAppLookOf(world));
    return true;
}
