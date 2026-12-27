import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {parsedHexColor, UiColorField, UiColorFieldState} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import {Color, hexColorText} from "@jsengine/engine/rendering";
import {rgbText} from "../../model/fieldValueText";
import {shownChoiceOf} from "./choiceDrawers";
import {COALESCES, focusedOrPressed, NO_EDIT, plainButton, sameValueForAll, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";

const FALLBACK_RGB = Color.hex("#000000");

export function rgbOfFieldValue(value: EditorFieldValue | undefined): Color {
    return parsedHexColor(rgbText(value ?? null)) ?? FALLBACK_RGB;
}

class ColorDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = COALESCES;
    private readonly color: Entity;
    private openedWith: readonly EditorFieldValue[] | undefined;

    public constructor(private readonly context: DrawerContext, values: readonly EditorFieldValue[]) {
        const shown = shownChoiceOf(values);
        this.color = context.spawn("color", [Object.assign(new UiColorField(), {value: rgbOfFieldValue(shown.value), mixed: shown.mixed}), plainButton()]);
        this.widgets = [this.color];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        const color = widgetOf(this.context.world, this.color, UiColorField);
        if (color === undefined) return false;
        const shown = shownChoiceOf(values);
        color.value = rgbOfFieldValue(shown.value);
        color.mixed = shown.mixed;
        return true;
    }

    public editing(): boolean {
        const state = widgetOf(this.context.world, this.color, UiColorFieldState);
        return focusedOrPressed(this.context.world, this.widgets) || (state !== undefined && (state.opening || state.popup !== NULL_ENTITY));
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const color = target === this.color && event === "change" ? widgetOf(this.context.world, this.color, UiColorField) : undefined;
        if (color === undefined) return NO_EDIT;
        this.openedWith ??= values;
        if (color.mixed) return valuesEdit(this.openedWith as readonly SceneJsonValue[]);
        return valuesEdit(sameValueForAll(values, hexColorText(color.value)));
    }

    public gestureEnded(): void {
        this.openedWith = undefined;
    }
}

export function colorDrawer(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new ColorDrawer(context, values);
}
