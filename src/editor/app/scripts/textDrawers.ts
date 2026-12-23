import type {Entity} from "@jsengine/engine/core";
import {MIXED_VALUE_TEXT, UiText, UiTextField} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import {NULL_STRING_PLACEHOLDER, parseStringText, parseTextLinesText, stringText, textLinesText} from "../../model/fieldValueText";
import {shownChoiceOf} from "./choiceDrawers";
import {editorAppLookOf} from "./editorAppLook";
import {fieldBox, fillWidth, focusedOrPressed, NO_EDIT, sameValueForAll, SEPARATE_STEPS, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {readOnlyFieldText} from "./readOnlyFieldText";
import {showTextArea, textAreaParts} from "./textAreaParts";
import type {ShownText} from "./textAreaParts";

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

function shownLinesOf(values: readonly EditorFieldValue[]): ShownText {
    const shown = shownChoiceOf(values);
    return {text: shown.mixed || shown.value === undefined ? NO_TEXT : textLinesText(shown.value), placeholder: shown.mixed ? MIXED_VALUE_TEXT : NO_PLACEHOLDER};
}

class TextLinesDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = SEPARATE_STEPS;
    private readonly lines: Entity;
    private shown: ShownText;

    public constructor(private readonly context: DrawerContext, values: readonly EditorFieldValue[]) {
        this.shown = shownLinesOf(values);
        this.lines = context.spawn("textLines", textAreaParts(context.world, this.shown));
        this.widgets = [this.lines];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        this.shown = shownLinesOf(values);
        return showTextArea(this.context.world, this.lines, this.shown);
    }

    public editing(): boolean {
        return focusedOrPressed(this.context.world, this.widgets);
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const field = target === this.lines && event === "submit" ? widgetOf(this.context.world, this.lines, UiTextField) : undefined;
        if (field === undefined || field.text === this.shown.text) return NO_EDIT;
        return valuesEdit(sameValueForAll(values, parseTextLinesText(field.text)));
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
