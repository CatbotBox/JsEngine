import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, Entity} from "@jsengine/engine/core";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {lineWidthUnits, NO_PICKER_DETAIL, NO_PICKER_GROUP, pickerItem, uiTextMetricsOf, UiOffset, UiPicker, UiPickerState, UiText} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import type {DragPayload} from "../../model/editorWorkspace";
import type {FieldChoice} from "../../model/referenceChoices";
import {textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {NO_EDIT, sameValueForAll, SEPARATE_STEPS, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";

export interface PickerChoice extends FieldChoice {
    readonly detail?: string;
}

export interface PickerSource {
    readonly placeholder: string;
    readonly chevronOrNone?: string;

    labelOf(values: readonly EditorFieldValue[]): string;

    choices(values: readonly EditorFieldValue[]): Promise<readonly PickerChoice[]>;

    droppedValue?(drag: DragPayload): SceneJsonValue | undefined;
}

const NO_CHOICES: readonly PickerChoice[] = [];
const NO_CHEVRON = "";
const CHEVRON_ANCHOR_X = 1;

class PickerDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = SEPARATE_STEPS;
    private readonly picker: Entity;
    private choices: readonly PickerChoice[] = NO_CHOICES;
    private shownValues: readonly EditorFieldValue[];
    private loadedPopup: Entity = NULL_ENTITY;
    private latestLoad = 0;

    public constructor(private readonly context: DrawerContext, private readonly source: PickerSource, values: readonly EditorFieldValue[], name: string, look: readonly Component[]) {
        this.shownValues = values;
        const chevron = source.chevronOrNone ?? NO_CHEVRON;
        const text = Object.assign(new UiText(), {text: source.labelOf(values), overflow: "ellipsis", trailingColumns: lineWidthUnits(chevron, uiTextMetricsOf(context.world))});
        this.picker = context.spawn(name, [Object.assign(new UiPicker(), {placeholder: source.placeholder}), text, ...look]);
        this.widgets = [this.picker];
        if (chevron !== NO_CHEVRON) this.spawnChevron(`${name}.chevron`, chevron);
    }

    private spawnChevron(name: string, chevron: string): void {
        const services = this.context.services;
        const look = editorAppLookOf(this.context.world);
        const placed = Object.assign(new UiOffset(), {anchorX: CHEVRON_ANCHOR_X, y: -look.glyphs.chevronRaiseRows});
        services.adopt(this.picker, [services.spawnUnder(this.picker, name, [textOf(chevron, look.text), placed])]);
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        this.shownValues = values;
        const text = widgetOf(this.context.world, this.picker, UiText);
        if (text === undefined) return false;
        text.text = this.source.labelOf(values);
        return true;
    }

    public editing(): boolean {
        const state = widgetOf(this.context.world, this.picker, UiPickerState);
        return state !== undefined && (state.opening || state.popup !== NULL_ENTITY);
    }

    public update(): void {
        const popup = widgetOf(this.context.world, this.picker, UiPickerState)?.popup ?? NULL_ENTITY;
        if (popup === NULL_ENTITY || popup === this.loadedPopup) return;
        this.loadedPopup = popup;
        void this.load(++this.latestLoad);
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const picker = target === this.picker && event === "submit" ? widgetOf(this.context.world, this.picker, UiPicker) : undefined;
        const choice = picker === undefined ? undefined : this.choices[picker.chosen];
        return choice === undefined ? NO_EDIT : valuesEdit(sameValueForAll(values, choice.value));
    }

    public dropped(target: Entity, drag: DragPayload, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const value = target === this.picker ? this.source.droppedValue?.(drag) : undefined;
        return value === undefined ? NO_EDIT : valuesEdit(sameValueForAll(values, value));
    }

    private async load(request: number): Promise<void> {
        try {
            const choices = await this.source.choices(this.shownValues);
            const picker = widgetOf(this.context.world, this.picker, UiPicker);
            if (request !== this.latestLoad || picker === undefined) return;
            this.choices = choices;
            picker.items = choices.map(choice => pickerItem(choice.label, NO_PICKER_GROUP, choice.detail ?? NO_PICKER_DETAIL));
        } catch (error) {
            this.context.services.reportError(error);
        }
    }
}

export function pickerDrawer(context: DrawerContext, source: PickerSource, values: readonly EditorFieldValue[], name: string, look: readonly Component[]): InspectorDrawer {
    return new PickerDrawer(context, source, values, name, look);
}
