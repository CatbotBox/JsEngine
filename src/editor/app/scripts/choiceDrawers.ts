import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, Entity} from "@jsengine/engine/core";
import {NO_DROPDOWN_SELECTION, UiDropdown, UiDropdownState, UiState, UiText, UiToggle} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import {assetPathOf} from "../../model/fieldValueText";
import {mixedValueOf} from "../../model/multiSelection";
import {focusedOrPressed, NO_EDIT, plainButton, sameValueForAll, SEPARATE_STEPS, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";

export interface ShownChoice {
    readonly value: EditorFieldValue | undefined;
    readonly mixed: boolean;
}

export function shownChoiceOf(values: readonly EditorFieldValue[]): ShownChoice {
    const shared = mixedValueOf(values);
    if (shared === undefined) return {value: undefined, mixed: false};
    return shared.mixed ? {value: shared.first, mixed: true} : {value: shared.value, mixed: false};
}

export function sharedAssetPathOf(values: readonly EditorFieldValue[]): string | undefined {
    const shown = shownChoiceOf(values);
    return shown.mixed ? undefined : assetPathOf(shown.value);
}

const NO_TOGGLE_LABEL = "";

class ToggleDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = SEPARATE_STEPS;
    private readonly toggle: Entity;

    public constructor(private readonly context: DrawerContext, values: readonly EditorFieldValue[], name: string, label: string, look: readonly Component[]) {
        const shown = shownChoiceOf(values);
        this.toggle = context.spawn(name, [Object.assign(new UiToggle(), {on: !shown.mixed && shown.value === true, mixed: shown.mixed}), Object.assign(new UiText(), {text: label}), ...look]);
        this.widgets = [this.toggle];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        const toggle = widgetOf(this.context.world, this.toggle, UiToggle);
        if (toggle === undefined) return false;
        const shown = shownChoiceOf(values);
        toggle.on = !shown.mixed && shown.value === true;
        toggle.mixed = shown.mixed;
        return true;
    }

    public editing(): boolean {
        return focusedOrPressed(this.context.world, this.widgets);
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const toggle = target === this.toggle && event === "change" ? widgetOf(this.context.world, this.toggle, UiToggle) : undefined;
        return toggle === undefined ? NO_EDIT : valuesEdit(sameValueForAll(values, toggle.on));
    }
}

class EnumDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = SEPARATE_STEPS;
    private readonly dropdown: Entity;

    public constructor(private readonly context: DrawerContext, private readonly names: readonly string[], values: readonly EditorFieldValue[], look: readonly Component[]) {
        const shown = shownChoiceOf(values);
        this.dropdown = context.spawn("enum", [Object.assign(new UiDropdown(), {options: [...names], selected: this.indexOf(shown.value), mixed: shown.mixed}), ...look]);
        this.widgets = [this.dropdown];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        const dropdown = widgetOf(this.context.world, this.dropdown, UiDropdown);
        if (dropdown === undefined) return false;
        const shown = shownChoiceOf(values);
        dropdown.selected = this.indexOf(shown.value);
        dropdown.mixed = shown.mixed;
        return true;
    }

    public editing(): boolean {
        const state = widgetOf(this.context.world, this.dropdown, UiDropdownState);
        return widgetOf(this.context.world, this.dropdown, UiState)?.pressed === true || (state !== undefined && (state.opening || state.popup !== NULL_ENTITY));
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const dropdown = target === this.dropdown && event === "change" ? widgetOf(this.context.world, this.dropdown, UiDropdown) : undefined;
        const name = dropdown === undefined ? undefined : this.names[dropdown.selected];
        return name === undefined ? NO_EDIT : valuesEdit(sameValueForAll(values, name));
    }

    private indexOf(value: EditorFieldValue | undefined): number {
        const index = typeof value === "string" ? this.names.indexOf(value) : NO_DROPDOWN_SELECTION;
        return index < 0 ? NO_DROPDOWN_SELECTION : index;
    }
}

function plainButtonLook(): readonly Component[] {
    return [plainButton()];
}

export function toggleDrawer(context: DrawerContext, values: readonly EditorFieldValue[], name: string, label: string = NO_TOGGLE_LABEL, look: readonly Component[] = plainButtonLook()): InspectorDrawer {
    return new ToggleDrawer(context, values, name, label, look);
}

export function enumDrawer(context: DrawerContext, names: readonly string[], values: readonly EditorFieldValue[], look: readonly Component[] = plainButtonLook()): InspectorDrawer {
    return new EnumDrawer(context, names, values, look);
}
