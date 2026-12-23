import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {UiNumberField, UiSlider, UiState, UiText, UiToggle} from "@jsengine/engine/ui";
import type {UiNumberLimits} from "@jsengine/engine/ui";
import type {EditorFieldValue, NumberFieldDescription} from "../../editorProtocol";
import {numericOf} from "../../model/fieldValueEdits";
import {wireNumber} from "../../model/fieldValueText";
import {mixedValueOf} from "../../model/multiSelection";
import {boundedNumber, FALLBACK_NUMBER, sharedFiniteNumber} from "../../model/numberFieldFlags";
import {textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {changedValuesEdit, steppedNumberValue, StepStart} from "./fieldSteps";
import {COALESCES, fieldBox, fillWidth, focusedOrPressed, NO_EDIT, plainButton, sameValueForAll, SEPARATE_STEPS, stepOf, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {coveringFlagOf, coveringPlaceholderOf, isUncappedNumber, numberFlagKinds, showNumberFlags, spawnNumberFlags} from "./numberFlags";
import type {NumberFlag} from "./numberFlags";
import {isShownValue, numberLimitsOf, sliderLimitsOf} from "./numberLimits";
import {showIf} from "./shownEntities";

const NO_PLACEHOLDER_TEXT = "";

class NumberDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public coalesces = COALESCES;
    private readonly limits: UiNumberLimits;
    private readonly slider: Entity;
    private readonly field: Entity;
    private readonly unit: Entity;
    private readonly flags: readonly NumberFlag[];
    private readonly placeholder: Entity;
    private readonly stepStart = new StepStart<EditorFieldValue>();
    private shown = Number.NaN;
    private shownMixed = false;
    private lastFinite: number | undefined = undefined;

    public constructor(private readonly context: DrawerContext, private readonly description: NumberFieldDescription, values: readonly EditorFieldValue[]) {
        this.limits = numberLimitsOf(description);
        this.remember(values);
        const sliderLimits = sliderLimitsOf(description);
        this.slider = sliderLimits === undefined ? NULL_ENTITY : context.spawn("slider", [Object.assign(new UiSlider(), sliderLimits, {value: this.sliderValue()}), plainButton()]);
        this.field = context.spawn("number", [Object.assign(new UiNumberField(), this.limits, {value: this.shown, mixed: this.shownMixed}), fillWidth(), fieldBox(context.world)]);
        const unit = description.options?.unit;
        this.unit = unit === undefined ? NULL_ENTITY : context.spawn("unit", [textOf(unit, editorAppLookOf(context.world).note)]);
        const placeholderText = coveringPlaceholderOf(description, values) ?? NO_PLACEHOLDER_TEXT;
        this.placeholder = numberFlagKinds(description).length === 0 ? NULL_ENTITY : context.spawn("numberPlaceholder", [Object.assign(new UiText(), {text: placeholderText, foreground: editorAppLookOf(context.world).note}), fillWidth()]);
        this.flags = spawnNumberFlags(context, description, values);
        this.widgets = [this.field, ...this.slider === NULL_ENTITY ? [] : [this.slider], ...this.flags.map(flag => flag.toggle)];
        this.showCovering(coveringFlagOf(this.flags, values));
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        this.remember(values);
        const widget = widgetOf(this.context.world, this.field, UiNumberField);
        if (widget === undefined) return false;
        widget.value = this.shown;
        widget.mixed = this.shownMixed;
        const slider = widgetOf(this.context.world, this.slider, UiSlider);
        if (slider !== undefined) slider.value = this.sliderValue();
        const covering = coveringFlagOf(this.flags, values);
        const placeholder = widgetOf(this.context.world, this.placeholder, UiText);
        if (placeholder !== undefined) placeholder.text = covering?.placeholder ?? NO_PLACEHOLDER_TEXT;
        this.showCovering(covering);
        return showNumberFlags(this.context.world, this.flags, values);
    }

    public editing(): boolean {
        return focusedOrPressed(this.context.world, [this.field]) || widgetOf(this.context.world, this.slider, UiState)?.pressed === true;
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const flag = this.flags.find(candidate => candidate.toggle === target);
        this.coalesces = flag === undefined ? COALESCES : SEPARATE_STEPS;
        if (flag !== undefined) return event === "change" ? this.flagEdit(flag, values) : NO_EDIT;
        const slider = target === this.slider && event === "change" ? widgetOf(this.context.world, this.slider, UiSlider) : undefined;
        if (slider !== undefined) return valuesEdit(sameValueForAll(values, wireNumber(slider.value)));
        const step = target === this.field ? stepOf(event) : undefined;
        if (step !== undefined) return changedValuesEdit(values, this.stepStart.valuesAt(step, () => values).map(value => steppedNumberValue(value, step.steps, this.limits)));
        const widget = target === this.field && event === "change" ? widgetOf(this.context.world, this.field, UiNumberField) : undefined;
        if (widget === undefined || (!this.shownMixed && isShownValue(widget.value, this.shown, this.limits))) return NO_EDIT;
        return valuesEdit(sameValueForAll(values, wireNumber(widget.value)));
    }

    private flagEdit(flag: NumberFlag, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const toggle = widgetOf(this.context.world, flag.toggle, UiToggle);
        if (toggle === undefined) return NO_EDIT;
        const finite = boundedNumber(this.lastFinite ?? FALLBACK_NUMBER, this.description.options, isUncappedNumber(this.description));
        return valuesEdit(sameValueForAll(values, toggle.on ? flag.onValue : finite));
    }

    private showCovering(covering: NumberFlag | undefined): void {
        if (this.placeholder === NULL_ENTITY) return;
        for (const entity of [this.slider, this.field, this.unit]) if (entity !== NULL_ENTITY) showIf(this.context.world, entity, covering === undefined);
        showIf(this.context.world, this.placeholder, covering !== undefined);
    }

    private sliderValue(): number {
        return Number.isNaN(this.shown) ? FALLBACK_NUMBER : this.shown;
    }

    private remember(values: readonly EditorFieldValue[]): void {
        const shared = mixedValueOf(values);
        this.shownMixed = shared?.mixed === true;
        this.shown = shared === undefined ? Number.NaN : numericOf(shared.mixed ? shared.first : shared.value);
        this.lastFinite = sharedFiniteNumber(values) ?? this.lastFinite;
    }
}

export function numberDrawer(context: DrawerContext, field: NumberFieldDescription, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new NumberDrawer(context, field, values);
}
