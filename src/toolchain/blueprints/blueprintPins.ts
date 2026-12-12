import {isBlueprintValue} from "../../engine/blueprints/blueprintValues";
import type {BlueprintValue, BlueprintValueType} from "../../engine/blueprints/blueprintValues";

export type BlueprintPinType = BlueprintValueType | "any" | "exec";
export type PinDirection = "in" | "out";

export interface BlueprintPin {
    readonly name: string;
    readonly direction: PinDirection;
    readonly type: BlueprintPinType;
    readonly fallback?: BlueprintValue;
}

export const EXEC_IN = "in";
export const EXEC_THEN = "then";

const LITERAL_TYPES: readonly BlueprintValueType[] = ["boolean", "string", "number", "vec2", "vec3"];

export function execInput(): BlueprintPin {
    return {name: EXEC_IN, direction: "in", type: "exec"};
}

export function execOutput(name: string = EXEC_THEN): BlueprintPin {
    return {name, direction: "out", type: "exec"};
}

export function dataInput(name: string, type: BlueprintValueType | "any", fallback?: BlueprintValue): BlueprintPin {
    return fallback === undefined ? {name, direction: "in", type} : {name, direction: "in", type, fallback};
}

export function dataOutput(name: string, type: BlueprintValueType): BlueprintPin {
    return {name, direction: "out", type};
}

export function linkAccepts(from: BlueprintPinType, to: BlueprintPinType): boolean {
    if (from === to) return true;
    if (from === "exec" || to === "exec") return false;
    return to === "any" || (from === "integer" && to === "number");
}

export function literalTypeOf(value: unknown): BlueprintValueType | undefined {
    return LITERAL_TYPES.find(type => isBlueprintValue(type, value));
}

export function literalFits(type: BlueprintValueType | "any", value: unknown): value is BlueprintValue {
    return type === "any" ? literalTypeOf(value) !== undefined : isBlueprintValue(type, value);
}
