import type {Entity} from "@jsengine/engine/core";
import {shortestFloat32} from "@jsengine/engine/math";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {UiVectorField, vectorAxisValue} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import {InvalidFieldText, numericOf} from "../../model/fieldValueEdits";
import {wireNumber} from "../../model/fieldValueText";
import {componentOfIndex} from "../../model/multiSelection";
import {sharedVectorAxis, withVectorComponent} from "../../model/vectorFieldValues";
import {changedValuesEdit, steppedVectorValue, StepStart} from "./fieldSteps";
import {COALESCES, fillWidth, invalidEdit, NO_EDIT, stepOf, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {NUMBER_DECIMALS} from "./numberLimits";
import {editedVectorAxes, showVector, shownVectorOf, vectorEditing} from "./vectorDrawerAxes";
import type {ShownVector} from "./vectorDrawerAxes";

const VECTOR_STEP = 0.1;
const EXACT = true;
const UNUSED_AXIS_VALUE = 0;
const NO_AXES: readonly number[] = [];

function shownVectorOfValues(values: readonly EditorFieldValue[], length: number): ShownVector {
    const numbers: number[] = [], mixed: boolean[] = [];
    for (let axis = 0; axis < length; axis++) {
        const shared = sharedVectorAxis(values, axis);
        mixed.push(shared === undefined && values.length > 0);
        numbers.push(shortestFloat32(numericOf(shared ?? componentOfIndex(values, axis)[0])));
    }
    return shownVectorOf(numbers, mixed);
}

class VectorDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = COALESCES;
    private readonly vector: Entity;
    private readonly stepStart = new StepStart<EditorFieldValue>();
    private shown: ShownVector;

    public constructor(private readonly context: DrawerContext, private readonly length: number, values: readonly EditorFieldValue[]) {
        this.shown = shownVectorOfValues(values, length);
        const [x = UNUSED_AXIS_VALUE, y = UNUSED_AXIS_VALUE, z = UNUSED_AXIS_VALUE] = this.shown.values;
        const field = Object.assign(new UiVectorField(), {axes: length, x, y, z, mixedAxes: this.shown.mixedAxes, step: VECTOR_STEP, decimals: NUMBER_DECIMALS, exact: EXACT});
        this.vector = context.spawn("vector", [field, fillWidth()]);
        this.widgets = [this.vector];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        this.shown = shownVectorOfValues(values, this.length);
        return showVector(this.context.world, this.vector, this.shown);
    }

    public editing(): boolean {
        return vectorEditing(this.context.world, this.vector);
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const vector = target === this.vector ? widgetOf(this.context.world, this.vector, UiVectorField) : undefined;
        if (vector === undefined) return NO_EDIT;
        const step = stepOf(event), axes = event === "change" ? editedVectorAxes(vector, this.shown) : NO_AXES;
        if (step === undefined && axes.length === 0) return NO_EDIT;
        try {
            if (step !== undefined) return changedValuesEdit(values, this.stepStart.valuesAt(step, () => values).map(value => steppedVectorValue(value, this.length, step, vector)));
            return valuesEdit(values.map(current => axes.reduce<SceneJsonValue>((value, axis) =>
                withVectorComponent(value as EditorFieldValue, this.length, axis, wireNumber(vectorAxisValue(vector, axis))), current as SceneJsonValue)));
        } catch (error) {
            if (error instanceof InvalidFieldText) return invalidEdit(error.reason);
            throw error;
        }
    }
}

export function vectorDrawer(context: DrawerContext, length: number, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new VectorDrawer(context, length, values);
}
