import type {Entity} from "../../engine/core";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";

export const TWEEN_TYPE_NAME_PREFIX = "Tween";
export const CURVE_COMPANION_SUFFIX = "Curve";
export const TWEEN_EASE_KEY = "ease";
export const CURVE_EASE_NAME = "Curve";

const CURVE_START = 0;
const CURVE_END = 1;
const LINEAR_TANGENT = 1;

export const LINEAR_CURVE_VALUE: SceneJsonObject = {
    keys: [
        {time: CURVE_START, value: CURVE_START, inTangent: LINEAR_TANGENT, outTangent: LINEAR_TANGENT},
        {time: CURVE_END, value: CURVE_END, inTangent: LINEAR_TANGENT, outTangent: LINEAR_TANGENT},
    ],
};

export const LINEAR_CURVE_COMPANION_VALUES: SceneJsonObject = {curve: LINEAR_CURVE_VALUE};

export interface TweenFieldEdit {
    readonly entity: Entity;
    readonly typeName: string;
    readonly key: string;
    readonly after: SceneJsonValue;
}

export interface CurveCompanionChange {
    readonly entity: Entity;
    readonly typeName: string;
    readonly present: boolean;
}

export function curveCompanionOf(typeName: string, knownTypeNames: ReadonlySet<string>): string | undefined {
    if (!typeName.startsWith(TWEEN_TYPE_NAME_PREFIX)) return undefined;
    const companion = `${typeName}${CURVE_COMPANION_SUFFIX}`;
    return knownTypeNames.has(companion) ? companion : undefined;
}

export function tweenOfCurveCompanion(typeName: string, knownTypeNames: ReadonlySet<string>): string | undefined {
    if (!typeName.startsWith(TWEEN_TYPE_NAME_PREFIX) || !typeName.endsWith(CURVE_COMPANION_SUFFIX) || !knownTypeNames.has(typeName)) return undefined;
    const tween = typeName.slice(0, typeName.length - CURVE_COMPANION_SUFFIX.length);
    return tween.length > TWEEN_TYPE_NAME_PREFIX.length && knownTypeNames.has(tween) ? tween : undefined;
}

export function isCurveCompanion(typeName: string, knownTypeNames: ReadonlySet<string>): boolean {
    return tweenOfCurveCompanion(typeName, knownTypeNames) !== undefined;
}

export function isTweenTypeName(typeName: string, knownTypeNames: ReadonlySet<string>): boolean {
    return curveCompanionOf(typeName, knownTypeNames) !== undefined;
}

export function curveCompanionChangesOf(edits: readonly TweenFieldEdit[], knownTypeNames: ReadonlySet<string>): CurveCompanionChange[] {
    const changes = new Map<string, CurveCompanionChange>();
    for (const edit of edits) {
        if (edit.key !== TWEEN_EASE_KEY) continue;
        const companion = curveCompanionOf(edit.typeName, knownTypeNames);
        if (companion === undefined) continue;
        changes.set(`${edit.entity}/${companion}`, {entity: edit.entity, typeName: companion, present: edit.after === CURVE_EASE_NAME});
    }
    return [...changes.values()];
}
