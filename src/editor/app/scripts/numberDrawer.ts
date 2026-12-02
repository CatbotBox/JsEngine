import type {Entity} from "@jsengine/engine/core";
import {roundToDecimals, UiNumberField} from "@jsengine/engine/ui";
import type {UiNumberLimits} from "@jsengine/engine/ui";
import type {EditorFieldValue, NumberFieldDescription} from "../../editorProtocol";
import {numericOf} from "../../model/fieldValueEdits";
import {wireNumber} from "../../model/fieldValueText";
import {mixedValueOf} from "../../model/multiSelection";
import {baseStepFor, decimalsOfIncrement} from "../../model/scrubMath";
import {COALESCES, fieldBox, fillWidth, focusedOrPressed, NO_EDIT, sameValueForAll, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";

export const NUMBER_DECIMALS = 2;

const INTEGER_DECIMALS = 0;

export function numberLimitsOf(field: NumberFieldDescription): UiNumberLimits {
    const integer = field.kind === "integer";
    const step = baseStepFor(field.options?.step, integer ? "integer" : "number");
    return {
        min: field.options?.min ?? Number.NEGATIVE_INFINITY,
        max: field.options?.max ?? Number.POSITIVE_INFINITY,
        step,
        decimals: integer ? INTEGER_DECIMALS : Math.max(NUMBER_DECIMALS, decimalsOfIncrement(step)),
    };
}

export function isShownRounding(edited: number, shown: number, decimals: number): boolean {
    return edited !== shown && edited === roundToDecimals(shown, decimals);
}

class NumberDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = COALESCES;
    private readonly field: Entity;
    private shown = Number.NaN;
    private shownMixed = false;

    public constructor(private readonly context: DrawerContext, private readonly limits: UiNumberLimits, values: readonly EditorFieldValue[]) {
        this.remember(values);
        this.field = context.spawn("number", [Object.assign(new UiNumberField(), limits, {value: this.shown, mixed: this.shownMixed}), fillWidth(), fieldBox()]);
        this.widgets = [this.field];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        this.remember(values);
        const widget = widgetOf(this.context.world, this.field, UiNumberField);
        if (widget === undefined) return false;
        widget.value = this.shown;
        widget.mixed = this.shownMixed;
        return true;
    }

    public editing(): boolean {
        return focusedOrPressed(this.context.world, this.widgets);
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const widget = target === this.field && event === "change" ? widgetOf(this.context.world, this.field, UiNumberField) : undefined;
        if (widget === undefined || (!this.shownMixed && isShownRounding(widget.value, this.shown, this.limits.decimals))) return NO_EDIT;
        return valuesEdit(sameValueForAll(values, wireNumber(widget.value)));
    }

    private remember(values: readonly EditorFieldValue[]): void {
        const shared = mixedValueOf(values);
        this.shownMixed = shared?.mixed === true;
        this.shown = shared === undefined ? Number.NaN : numericOf(shared.mixed ? shared.first : shared.value);
    }
}

export function numberDrawer(context: DrawerContext, field: NumberFieldDescription, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new NumberDrawer(context, numberLimitsOf(field), values);
}
