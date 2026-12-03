import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiButton, UiTooltip} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import type {DragPayload} from "../../model/editorWorkspace";
import {textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {laterEdit, NO_EDIT, sameValueForAll, SEPARATE_STEPS, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";

const NO_PADDING_Y = 0;

export function pickEntityTooltip(fieldKey: string): string {
    return `Pick ${fieldKey} by clicking an entity in the Scene view, or drop one from the Hierarchy`;
}

class EntityPickDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = SEPARATE_STEPS;
    private readonly pick: Entity;
    private armed = false;
    private shownArmed = false;

    public constructor(private readonly context: DrawerContext, private readonly picker: InspectorDrawer) {
        const look = editorAppLookOf(context.world);
        const button = Object.assign(new UiButton(), {paddingX: look.inspector.pickPaddingX, paddingY: NO_PADDING_Y});
        this.pick = context.spawn("pickEntity", [button, textOf(look.glyphs.pickEntity, look.note), Object.assign(new UiTooltip(), {text: pickEntityTooltip(context.field.key)})]);
        this.widgets = [...picker.widgets, this.pick];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        return this.picker.show(values);
    }

    public editing(): boolean {
        return this.picker.editing();
    }

    public update(): void {
        this.picker.update?.();
        if (this.armed === this.shownArmed) return;
        const button = widgetOf(this.context.world, this.pick, UiButton);
        if (button === undefined) return;
        this.shownArmed = this.armed;
        button.background = this.armed ? editorAppLookOf(this.context.world).toolbarChecked : TextColor.DEFAULT;
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        if (target !== this.pick) return this.picker.edited(target, event, values);
        if (event !== "click" || this.armed) return NO_EDIT;
        this.armed = true;
        return laterEdit(this.context.services.pickEntity().then(entity => {
            this.armed = false;
            return entity === undefined ? NO_EDIT : valuesEdit(sameValueForAll(values, entity));
        }));
    }

    public dropped(target: Entity, drag: DragPayload, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        return this.picker.dropped?.(target, drag, values);
    }
}

export function entityPickDrawer(context: DrawerContext, picker: InspectorDrawer): InspectorDrawer {
    return new EntityPickDrawer(context, picker);
}
