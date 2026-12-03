import type {Entity} from "@jsengine/engine/core";
import {MIXED_VALUE_TEXT, UiLayout, UiText, UiTextField} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import {NULL_STRING_PLACEHOLDER, parseStringText, stringText, textLinesText} from "../../model/fieldValueText";
import {shownChoiceOf} from "./choiceDrawers";
import {editorAppLookOf} from "./editorAppLook";
import {fieldBox, fillWidth, focusedOrPressed, NO_EDIT, sameValueForAll, SEPARATE_STEPS, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {readOnlyFieldText} from "./readOnlyFieldText";

const NO_TEXT = "";
const NO_PLACEHOLDER = "";
const NEVER_EDITING = false;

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

    public constructor(private readonly context: DrawerContext, values: readonly EditorFieldValue[]) {
        const look = editorAppLookOf(context.world);
        const padding = Object.assign(new UiLayout(), {paddingLeft: look.fieldPaddingX, paddingRight: look.fieldPaddingX, paddingTop: look.fieldPaddingY, paddingBottom: look.fieldPaddingY});
        this.lines = context.spawn("textLines", [Object.assign(new UiText(), {text: textLinesOf(values), foreground: look.text}), padding, fillWidth(), fieldBox(context.world)]);
        this.widgets = [this.lines];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        const lines = widgetOf(this.context.world, this.lines, UiText);
        if (lines === undefined) return false;
        lines.text = textLinesOf(values);
        return true;
    }

    public editing(): boolean {
        return NEVER_EDITING;
    }

    public edited(): DrawerEdit | undefined {
        return NO_EDIT;
    }
}

function textLinesOf(values: readonly EditorFieldValue[]): string {
    const shown = shownChoiceOf(values);
    if (shown.mixed) return MIXED_VALUE_TEXT;
    return shown.value === undefined ? NO_TEXT : textLinesText(shown.value);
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
