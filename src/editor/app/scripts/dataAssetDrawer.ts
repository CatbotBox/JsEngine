import type {Entity} from "@jsengine/engine/core";
import {UiInteractable, UiTooltip} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import type {DragPayload} from "../../model/editorWorkspace";
import {assetPathOf} from "../../model/fieldValueText";
import {shownChoiceOf} from "./choiceDrawers";
import {showDisabled, textOf} from "./dialogTree";
import {fieldButton, laterEdit, NO_EDIT, sameValueForAll, SEPARATE_STEPS, valuesEdit} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";

export const OPEN_DATA_ASSET_TEXT = "Open";
export const CREATE_DATA_ASSET_TEXT = "New";

function sharedPathOf(values: readonly EditorFieldValue[]): string | undefined {
    const shown = shownChoiceOf(values);
    return shown.mixed ? undefined : assetPathOf(shown.value);
}

function tooltipOf(text: string): UiTooltip {
    return Object.assign(new UiTooltip(), {text});
}

class DataAssetDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = SEPARATE_STEPS;
    private readonly open: Entity;
    private readonly create: Entity;

    public constructor(private readonly context: DrawerContext, private readonly assetType: string, private readonly picker: InspectorDrawer, values: readonly EditorFieldValue[]) {
        const field = context.field.key;
        this.open = context.spawn("openDataAsset", [fieldButton(context.world), textOf(OPEN_DATA_ASSET_TEXT), Object.assign(new UiInteractable(), {disabled: sharedPathOf(values) === undefined}),
            tooltipOf(`Open the ${assetType} data asset of ${field} in the Data Assets panel`)]);
        this.create = context.spawn("newDataAsset", [fieldButton(context.world), textOf(CREATE_DATA_ASSET_TEXT), tooltipOf(`Create a new ${assetType} data asset with default values and assign it to ${field}`)]);
        this.widgets = [...picker.widgets, this.open, this.create];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        showDisabled(this.context.world, this.open, sharedPathOf(values) === undefined);
        return this.picker.show(values);
    }

    public editing(): boolean {
        return this.picker.editing();
    }

    public update(): void {
        this.picker.update?.();
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        if (target === this.open) {
            const path = sharedPathOf(values);
            if (event === "click" && path !== undefined) this.context.services.openDataAsset(path);
            return NO_EDIT;
        }
        if (target !== this.create) return this.picker.edited(target, event, values);
        if (event !== "click") return NO_EDIT;
        return laterEdit(this.context.services.createDataAsset(this.assetType).then(path => path === undefined ? NO_EDIT : valuesEdit(sameValueForAll(values, {path}))));
    }

    public dropped(target: Entity, drag: DragPayload, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        return this.picker.dropped?.(target, drag, values);
    }
}

export function dataAssetDrawer(context: DrawerContext, assetType: string, picker: InspectorDrawer, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new DataAssetDrawer(context, assetType, picker, values);
}
