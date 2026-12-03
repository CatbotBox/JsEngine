import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {MIXED_VALUE_TEXT, UiDropdown, UiDropdownState, UiTextField} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import {parseTextColorParts, TEXT_COLOR_MODES, TEXT_COLOR_PLACEHOLDERS, textColorParts, textForTextColorMode} from "../../model/fieldValueText";
import type {TextColorParts} from "../../model/fieldValueText";
import {mixedValueOf} from "../../model/multiSelection";
import {fieldBox, fillWidth, focusedOrPressed, invalidEdit, NO_EDIT, plainButton, sameValueForAll, SEPARATE_STEPS, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";

const NO_TEXT = "";

function shownPartsOf(values: readonly EditorFieldValue[]): TextColorParts | undefined {
    const shared = mixedValueOf(values);
    return shared === undefined || shared.mixed ? undefined : textColorParts(shared.value);
}

class TextColorDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = SEPARATE_STEPS;
    private readonly mode: Entity;
    private readonly text: Entity;
    private shown: TextColorParts | undefined;

    public constructor(private readonly context: DrawerContext, values: readonly EditorFieldValue[]) {
        this.shown = shownPartsOf(values);
        this.mode = context.spawn("textColorMode", [Object.assign(new UiDropdown(), {options: [...TEXT_COLOR_MODES]}), plainButton()]);
        this.text = context.spawn("textColorValue", [new UiTextField(), fillWidth(), fieldBox(context.world)]);
        this.widgets = [this.mode, this.text];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        const world = this.context.world;
        const mode = widgetOf(world, this.mode, UiDropdown), text = widgetOf(world, this.text, UiTextField);
        if (mode === undefined || text === undefined) return false;
        const shown = this.shown = shownPartsOf(values);
        mode.mixed = shown === undefined;
        if (shown !== undefined) mode.selected = TEXT_COLOR_MODES.indexOf(shown.mode);
        text.text = shown?.text ?? NO_TEXT;
        text.placeholder = shown === undefined ? MIXED_VALUE_TEXT : TEXT_COLOR_PLACEHOLDERS[shown.mode];
        return true;
    }

    public editing(): boolean {
        const state = widgetOf(this.context.world, this.mode, UiDropdownState);
        return focusedOrPressed(this.context.world, this.widgets) || (state !== undefined && (state.opening || state.popup !== NULL_ENTITY));
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const world = this.context.world;
        const selected = widgetOf(world, this.mode, UiDropdown)?.selected;
        const mode = selected === undefined ? undefined : TEXT_COLOR_MODES[selected];
        const typed = widgetOf(world, this.text, UiTextField)?.text;
        if (mode === undefined || typed === undefined) return NO_EDIT;
        const modeChanged = target === this.mode && event === "change";
        const textSubmitted = target === this.text && event === "submit" && typed !== this.shown?.text;
        if (!modeChanged && !textSubmitted) return NO_EDIT;
        const parsed = parseTextColorParts({mode, text: modeChanged ? textForTextColorMode(mode, typed) : typed});
        return parsed.valid ? valuesEdit(sameValueForAll(values, parsed.value)) : invalidEdit(parsed.reason);
    }
}

export function textColorDrawer(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new TextColorDrawer(context, values);
}
