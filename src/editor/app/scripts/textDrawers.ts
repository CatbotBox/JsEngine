import type {Entity} from "@jsengine/engine/core";
import {MIXED_VALUE_TEXT, textLines, UiLayout, UiSize, UiText, UiTextField} from "@jsengine/engine/ui";
import {UiTextArea} from "@jsengine/engine/ui/textArea";
import type {EditorFieldValue} from "../../editorProtocol";
import {NULL_STRING_PLACEHOLDER, parseStringText, parseTextLinesText, stringText, textLinesText} from "../../model/fieldValueText";
import {shownChoiceOf} from "./choiceDrawers";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {fieldBox, fillWidth, focusedOrPressed, NO_EDIT, sameValueForAll, SEPARATE_STEPS, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {readOnlyFieldText} from "./readOnlyFieldText";

const NO_TEXT = "";
const NO_PLACEHOLDER = "";
const NEVER_EDITING = false;
const MIN_TEXT_AREA_ROWS = 2;
const MAX_TEXT_AREA_ROWS = 12;
const VERTICAL_PADDING_EDGES = 2;

export function textAreaRows(text: string): number {
    return Math.max(MIN_TEXT_AREA_ROWS, Math.min(MAX_TEXT_AREA_ROWS, textLines(text).length));
}

function textAreaHeight(text: string, look: EditorAppLook): number {
    return textAreaRows(text) + look.fieldPaddingY * VERTICAL_PADDING_EDGES;
}

class StringDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = SEPARATE_STEPS;
    private readonly field: Entity;
    private shownText = NO_TEXT;

    public constructor(private readonly context: DrawerContext, private readonly nullable: boolean, values: readonly EditorFieldValue[]) {
        const placeholder = this.remember(values);
        this.field = context.spawn("string", [Object.assign(new UiTextField(), {text: this.shownText, placeholder}), fillWidth(), fieldBox(context.world)]);
        this.widgets = [this.field];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        const placeholder = this.remember(values);
        const field = widgetOf(this.context.world, this.field, UiTextField);
        if (field === undefined) return false;
        field.text = this.shownText;
        field.placeholder = placeholder;
        return true;
    }

    public editing(): boolean {
        return focusedOrPressed(this.context.world, this.widgets);
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const field = target === this.field && event === "submit" ? widgetOf(this.context.world, this.field, UiTextField) : undefined;
        if (field === undefined || field.text === this.shownText) return NO_EDIT;
        return valuesEdit(sameValueForAll(values, parseStringText(field.text, {nullable: this.nullable})));
    }

    private remember(values: readonly EditorFieldValue[]): string {
        const shown = shownChoiceOf(values);
        this.shownText = shown.mixed || shown.value === undefined ? NO_TEXT : stringText(shown.value);
        return shown.mixed ? MIXED_VALUE_TEXT : this.nullable ? NULL_STRING_PLACEHOLDER : NO_PLACEHOLDER;
    }
}

class ReadOnlyDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = SEPARATE_STEPS;
    private readonly line: Entity;

    public constructor(private readonly context: DrawerContext, values: readonly EditorFieldValue[]) {
        this.line = context.spawn("readOnly", [Object.assign(new UiText(), {text: this.textOf(values), overflow: "ellipsis", foreground: editorAppLookOf(context.world).note}), fillWidth()]);
        this.widgets = [this.line];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        const line = widgetOf(this.context.world, this.line, UiText);
        if (line === undefined) return false;
        line.text = this.textOf(values);
        return true;
    }

    public editing(): boolean {
        return NEVER_EDITING;
    }

    public edited(): DrawerEdit | undefined {
        return NO_EDIT;
    }

    private textOf(values: readonly EditorFieldValue[]): string {
        const shown = shownChoiceOf(values);
        if (shown.mixed) return MIXED_VALUE_TEXT;
        return shown.value === undefined ? NO_TEXT : readOnlyFieldText(this.context.field, shown.value, entity => this.context.entityName(entity));
    }
}

class TextLinesDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = SEPARATE_STEPS;
    private readonly lines: Entity;
    private shownText = NO_TEXT;

    public constructor(private readonly context: DrawerContext, values: readonly EditorFieldValue[]) {
        const look = editorAppLookOf(context.world);
        const placeholder = this.remember(values);
        const padding = Object.assign(new UiLayout(), {paddingLeft: look.fieldPaddingX, paddingRight: look.fieldPaddingX, paddingTop: look.fieldPaddingY, paddingBottom: look.fieldPaddingY});
        const size = Object.assign(fillWidth(), {heightMode: "fixed", height: textAreaHeight(this.shownText, look)});
        const field = Object.assign(new UiTextField(), {text: this.shownText, placeholder, selectOnFocus: false});
        this.lines = context.spawn("textLines", [new UiTextArea(), field, padding, size, fieldBox(context.world)]);
        this.widgets = [this.lines];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        const placeholder = this.remember(values);
        const world = this.context.world;
        const field = widgetOf(world, this.lines, UiTextField), size = widgetOf(world, this.lines, UiSize);
        if (field === undefined || size === undefined) return false;
        field.text = this.shownText;
        field.placeholder = placeholder;
        size.height = textAreaHeight(this.shownText, editorAppLookOf(world));
        return true;
    }

    public editing(): boolean {
        return focusedOrPressed(this.context.world, this.widgets);
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const field = target === this.lines && event === "submit" ? widgetOf(this.context.world, this.lines, UiTextField) : undefined;
        if (field === undefined || field.text === this.shownText) return NO_EDIT;
        return valuesEdit(sameValueForAll(values, parseTextLinesText(field.text)));
    }

    private remember(values: readonly EditorFieldValue[]): string {
        const shown = shownChoiceOf(values);
        this.shownText = shown.mixed || shown.value === undefined ? NO_TEXT : textLinesText(shown.value);
        return shown.mixed ? MIXED_VALUE_TEXT : NO_PLACEHOLDER;
    }
}

export function textLinesDrawer(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new TextLinesDrawer(context, values);
}

export function stringDrawer(context: DrawerContext, nullable: boolean, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new StringDrawer(context, nullable, values);
}

export function readOnlyDrawer(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new ReadOnlyDrawer(context, values);
}
