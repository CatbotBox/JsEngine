import {isAssetPath, isBlueprintAssetType, isBlueprintValue} from "../../engine/blueprints/blueprintValues";
import type {BlueprintValue, BlueprintValueType} from "../../engine/blueprints/blueprintValues";

export type BlueprintDataType = BlueprintValueType | "pendingEntity";
export type BlueprintInputType = BlueprintDataType | "any";
export type BlueprintPinType = BlueprintInputType | "exec";
export type PinDirection = "in" | "out";

export interface BlueprintPin {
    readonly name: string;
    readonly direction: PinDirection;
    readonly type: BlueprintPinType;
    readonly fallback?: BlueprintValue;
    readonly optional?: boolean;
}

export const EXEC_IN = "in";
export const EXEC_THEN = "then";
export const PENDING_ENTITY = "pendingEntity";

const LITERAL_TYPES: readonly BlueprintValueType[] = ["boolean", "string", "number", "vec2", "vec3"];
const OPTIONAL = true;

export function execInput(): BlueprintPin {
    return {name: EXEC_IN, direction: "in", type: "exec"};
}

export function execOutput(name: string = EXEC_THEN): BlueprintPin {
    return {name, direction: "out", type: "exec"};
}

export function dataInput(name: string, type: BlueprintInputType, fallback?: BlueprintValue): BlueprintPin {
    return fallback === undefined ? {name, direction: "in", type} : {name, direction: "in", type, fallback};
}

export function optionalInput(name: string, type: BlueprintInputType): BlueprintPin {
    return {name, direction: "in", type, optional: OPTIONAL};
}

export function dataOutput(name: string, type: BlueprintDataType): BlueprintPin {
    return {name, direction: "out", type};
}

export function linkAccepts(from: BlueprintPinType, to: BlueprintPinType): boolean {
    if (from === to) return true;
    if (from === "exec" || to === "exec" || from === PENDING_ENTITY) return false;
    if (to === PENDING_ENTITY) return from === "entity";
    return to === "any" || (from === "integer" && to === "number");
}

export function literalTypeOf(value: unknown): BlueprintValueType | undefined {
    return LITERAL_TYPES.find(type => isBlueprintValue(type, value));
}

export function literalFits(type: BlueprintInputType, value: unknown): value is BlueprintValue {
    if (type === "any") return literalTypeOf(value) !== undefined;
    if (type === "entity" || type === PENDING_ENTITY) return false;
    return isBlueprintAssetType(type) ? isAssetPath(value) : isBlueprintValue(type, value);
}
