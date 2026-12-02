import type {ReplicatedComponentLayout, ReplicationLayout} from "./replicationLayout";

const NOT_CARRIED = 0;

function isSameWire(a: number, b: number): boolean {
    return a === b || (a !== a && b !== b);
}

export function replicatedSlotDiffers(current: Float64Array, baseline: Float64Array, slot: number): boolean {
    return !isSameWire(current[slot], baseline[slot]);
}

export function replicatedComponentDiffers(component: ReplicatedComponentLayout, current: Float64Array, baseline: Float64Array): boolean {
    const start = component.slotOffset;
    for (let i = start; i < start + component.slotCount; i++) {
        if (!isSameWire(current[i], baseline[i])) return true;
    }
    return false;
}

export function replicatedValuesDiffer(layout: ReplicationLayout, carried: Uint8Array, current: Float64Array, baseline: Float64Array): boolean {
    const components = layout.components;
    for (let c = 0; c < components.length; c++) {
        if (carried[c] !== NOT_CARRIED && replicatedComponentDiffers(components[c], current, baseline)) return true;
    }
    return false;
}
