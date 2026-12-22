import {isControlCode, isReservedCode, SPARE_CODES} from "./controlCodes";
import type {ControlCode, ControlDevice} from "./controlCodes";

export type ShippedCodes = ReadonlyMap<string, ControlCode | undefined>;
export type ControlChanges = ReadonlyMap<string, ControlCode>;

export const NO_CONTROL_CHANGES: ControlChanges = new Map();

export const AssignmentResult = {
    Assigned: "assigned",
    Swapped: "swapped",
    Reserved: "reserved",
    NoneSpare: "noneSpare",
} as const;

export type AssignmentResult = typeof AssignmentResult[keyof typeof AssignmentResult];

export interface ControlAssignment {
    readonly result: AssignmentResult;
    readonly changes: ControlChanges;
    readonly displaced: string | undefined;
}

export function currentCode(shipped: ShippedCodes, changes: ControlChanges, action: string): ControlCode | undefined {
    return changes.get(action) ?? shipped.get(action);
}

export function actionUsing(shipped: ShippedCodes, changes: ControlChanges, code: ControlCode, exceptAction: string): string | undefined {
    for (const action of shipped.keys()) if (action !== exceptAction && currentCode(shipped, changes, action) === code) return action;
    return undefined;
}

function isAssignable(device: ControlDevice, shipped: ShippedCodes, action: string, code: ControlCode): boolean {
    return isControlCode(device, code) && (!isReservedCode(device, code) || shipped.get(action) === code);
}

function changedTo(shipped: ShippedCodes, changes: ControlChanges, action: string, code: ControlCode | undefined): ControlChanges {
    const changed = new Map(changes);
    if (code === undefined || code === shipped.get(action)) changed.delete(action);
    else changed.set(action, code);
    return changed;
}

function spareCode(device: ControlDevice, shipped: ShippedCodes, changes: ControlChanges, action: string): ControlCode | undefined {
    const shippedCode = shipped.get(action), candidates = shippedCode === undefined ? SPARE_CODES[device] : [shippedCode, ...SPARE_CODES[device]];
    return candidates.find(code => actionUsing(shipped, changes, code, action) === undefined);
}

export function assignedControl(device: ControlDevice, shipped: ShippedCodes, changes: ControlChanges, action: string, code: ControlCode): ControlAssignment {
    if (!isAssignable(device, shipped, action, code)) return {result: AssignmentResult.Reserved, changes, displaced: undefined};
    const displaced = actionUsing(shipped, changes, code, action), assigned = changedTo(shipped, changes, action, code);
    if (displaced === undefined) return {result: AssignmentResult.Assigned, changes: assigned, displaced};
    const freed = currentCode(shipped, changes, action);
    if (freed !== undefined && isAssignable(device, shipped, displaced, freed)) return {result: AssignmentResult.Swapped, changes: changedTo(shipped, assigned, displaced, freed), displaced};
    if (freed === undefined && shipped.get(displaced) === undefined) return {result: AssignmentResult.Swapped, changes: changedTo(shipped, assigned, displaced, undefined), displaced};
    const spare = spareCode(device, shipped, assigned, displaced);
    if (spare === undefined) return {result: AssignmentResult.NoneSpare, changes, displaced};
    return {result: AssignmentResult.Swapped, changes: changedTo(shipped, assigned, displaced, spare), displaced};
}

export function fittingChanges(device: ControlDevice, shipped: ShippedCodes, saved: ControlChanges, ignored: (action: string, code: ControlCode) => void): ControlChanges {
    const fitting = new Map<string, ControlCode>();
    for (const [action, code] of saved) {
        if (!shipped.has(action) || !isAssignable(device, shipped, action, code)) ignored(action, code);
        else if (code !== shipped.get(action)) fitting.set(action, code);
    }
    for (let clash = clashingAction(shipped, fitting); clash !== undefined; clash = clashingAction(shipped, fitting)) {
        ignored(clash, fitting.get(clash)!);
        fitting.delete(clash);
    }
    return fitting;
}

function clashingAction(shipped: ShippedCodes, changes: ControlChanges): string | undefined {
    for (const [action, code] of [...changes].reverse()) if (actionUsing(shipped, changes, code, action) !== undefined) return action;
    return undefined;
}
