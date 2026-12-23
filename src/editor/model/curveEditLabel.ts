import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import {CURVE_PRESETS, sameCurveKeys} from "../../engine/ui/curve/curveKeys";

const MOVE_KEY_LABEL = "Move Curve Key";
const EDIT_TANGENT_LABEL = "Edit Curve Tangent";
const ADD_KEY_LABEL = "Add Curve Key";
const DELETE_KEY_LABEL = "Delete Curve Key";

export function curveEditLabel(before: readonly EaseCurveKey[], after: readonly EaseCurveKey[]): string {
    const preset = CURVE_PRESETS.find(candidate => sameCurveKeys(candidate.keys, after));
    if (preset !== undefined) return `Apply ${preset.name} Curve`;
    if (after.length !== before.length) return after.length > before.length ? ADD_KEY_LABEL : DELETE_KEY_LABEL;
    const moved = after.some((key, index) => key.time !== before[index].time || key.value !== before[index].value);
    return moved ? MOVE_KEY_LABEL : EDIT_TANGENT_LABEL;
}
