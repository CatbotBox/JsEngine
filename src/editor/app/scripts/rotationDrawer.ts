import type {Entity} from "@jsengine/engine/core";
import {UiVectorField, vectorAxisValue} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import {quaternionOfEulerDegrees} from "../../model/fieldValueText";
import type {EulerDegrees} from "../../model/fieldValueText";
import {areFiniteDegrees, degreesWithAxis, rememberRotationDegrees, rotationDegreesOf, sharedEulerAxisText, VEC3_AXES} from "../../model/vectorFieldValues";
import {steppedFinite, StepStart} from "./fieldSteps";
import {COALESCES, fillWidth, invalidEdit, NO_EDIT, stepOf, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {editedVectorAxes, showVector, shownVectorOf, vectorEditing} from "./vectorDrawerAxes";
import type {ShownVector} from "./vectorDrawerAxes";

export const ROTATION_UNIT = "°";
export const NOT_FINITE_ROTATION_REASON = "A rotation needs finite angles";

const ROTATION_STEP_DEGREES = 1;
const ROTATION_DECIMALS = 1;
const EXACT = true;
const AXES = [0, 1, 2];
const UNREADABLE_DEGREES = Number.NaN;
const NO_AXES: readonly number[] = [];

class RotationDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = COALESCES;
    private readonly vector: Entity;
    private readonly stepStart = new StepStart<EulerDegrees>();
    private shown: ShownVector;

    public constructor(private readonly context: DrawerContext, values: readonly EditorFieldValue[]) {
        this.shown = this.shownOf(values);
        const [x, y, z] = this.shown.values;
        const field = Object.assign(new UiVectorField(), {axes: VEC3_AXES, x, y, z, mixedAxes: this.shown.mixedAxes, step: ROTATION_STEP_DEGREES, decimals: ROTATION_DECIMALS, exact: EXACT, unit: ROTATION_UNIT});
        this.vector = context.spawn("rotation", [field, fillWidth()]);
        this.widgets = [this.vector];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        this.shown = this.shownOf(values);
        return showVector(this.context.world, this.vector, this.shown);
    }

    public editing(): boolean {
        return vectorEditing(this.context.world, this.vector);
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const vector = target === this.vector ? widgetOf(this.context.world, this.vector, UiVectorField) : undefined;
        if (vector === undefined) return NO_EDIT;
        const step = stepOf(event);
        if (step !== undefined) return this.degreesEdit(degreesWithAxis(this.stepStart.valuesAt(step, () => this.degreesOf(values)), step.index, current => steppedFinite(current, step.steps, vector)));
        const axes = event === "change" ? editedVectorAxes(vector, this.shown) : NO_AXES;
        if (axes.length === 0) return NO_EDIT;
        return this.degreesEdit(axes.reduce((degrees, axis) => degreesWithAxis(degrees, axis, () => vectorAxisValue(vector, axis)), this.degreesOf(values)));
    }

    private degreesEdit(degrees: readonly EulerDegrees[]): DrawerEdit {
        if (!areFiniteDegrees(degrees)) return invalidEdit(NOT_FINITE_ROTATION_REASON);
        return valuesEdit(degrees.map(quaternionOfEulerDegrees), stored => rememberRotationDegrees(this.context.rotations, this.context.inspected, stored, degrees));
    }

    private degreesOf(values: readonly EditorFieldValue[]): EulerDegrees[] {
        return rotationDegreesOf(this.context.rotations, this.context.inspected, values);
    }

    private shownOf(values: readonly EditorFieldValue[]): ShownVector {
        const degrees = this.degreesOf(values);
        return shownVectorOf(AXES.map(axis => degrees[0]?.[axis] ?? UNREADABLE_DEGREES), AXES.map(axis => degrees.length > 0 && sharedEulerAxisText(degrees, axis) === undefined));
    }
}

export function rotationDrawer(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new RotationDrawer(context, values);
}
