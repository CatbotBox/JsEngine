import {shortestFloat32} from "@jsengine/engine/math";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {steppedNumber} from "@jsengine/engine/ui";
import type {UiNumberLimits} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import {numericOf} from "../../model/fieldValueEdits";
import {wireNumber} from "../../model/fieldValueText";
import {fieldValuesEqual} from "../../model/multiSelection";
import {vectorComponents, withVectorComponent} from "../../model/vectorFieldValues";
import type {FieldStep} from "../../project/editorExtensions";
import {NO_EDIT, valuesEdit} from "./inspectorDrawer";
import type {DrawerEdit} from "./inspectorDrawer";

export class StepStart<Value> {
    private values: readonly Value[] | undefined;

    public valuesAt(step: FieldStep, current: () => readonly Value[]): readonly Value[] {
        if (step.begins) this.values = undefined;
        return this.values ??= current();
    }
}

export function steppedFinite(value: number, steps: number, limits: Readonly<UiNumberLimits>): number {
    return Number.isFinite(value) ? steppedNumber(value, steps, limits) : value;
}

export function steppedNumberValue(value: EditorFieldValue, steps: number, limits: Readonly<UiNumberLimits>): SceneJsonValue {
    const number = numericOf(value);
    return Number.isFinite(number) ? wireNumber(steppedNumber(number, steps, limits)) : value as SceneJsonValue;
}

export function steppedVectorValue(value: EditorFieldValue, length: number, step: FieldStep, limits: Readonly<UiNumberLimits>): SceneJsonValue {
    const number = numericOf(vectorComponents(value, length)[step.index]);
    return Number.isFinite(number) ? withVectorComponent(value, length, step.index, wireNumber(steppedNumber(shortestFloat32(number), step.steps, limits))) : value as SceneJsonValue;
}

export function changedValuesEdit(before: readonly EditorFieldValue[], after: readonly SceneJsonValue[]): DrawerEdit | undefined {
    return after.every((value, index) => fieldValuesEqual(value, before[index])) ? NO_EDIT : valuesEdit(after);
}
