export type Axis = 0 | 1;
export type AxisArrays = [Float64Array, Float64Array];

export const AXIS_X: Axis = 0;
export const AXIS_Y: Axis = 1;
export const AXES: readonly Axis[] = [AXIS_X, AXIS_Y];
export const NO_PREVIOUS_NODE = -1;

const UNSET_VALUE = 0;
const UNSET_FLAGS = 0;

export function crossOf(axis: Axis): Axis {
    return axis === AXIS_X ? AXIS_Y : AXIS_X;
}

export function axisArrays(capacity: number): AxisArrays {
    return [new Float64Array(capacity), new Float64Array(capacity)];
}

export function grownColumn(column: Float64Array, capacity: number): Float64Array {
    if (column.length >= capacity) return column;
    const grown = new Float64Array(capacity);
    grown.set(column);
    return grown;
}

export function grownFlags(flags: Uint8Array, capacity: number): Uint8Array {
    if (flags.length >= capacity) return flags;
    const grown = new Uint8Array(capacity);
    grown.set(flags);
    return grown;
}

export function grownAxisArrays(arrays: AxisArrays, capacity: number): AxisArrays {
    return [grownColumn(arrays[AXIS_X], capacity), grownColumn(arrays[AXIS_Y], capacity)];
}

export function remapColumn(column: Float64Array, scratch: Float64Array, previousNodeOf: Int32Array, count: number): void {
    scratch.set(column);
    for (let node = 0; node < count; node++) {
        const previous = previousNodeOf[node];
        column[node] = previous === NO_PREVIOUS_NODE ? UNSET_VALUE : scratch[previous];
    }
}

export function remapFlags(flags: Uint8Array, scratch: Uint8Array, previousNodeOf: Int32Array, count: number): void {
    scratch.set(flags);
    for (let node = 0; node < count; node++) {
        const previous = previousNodeOf[node];
        flags[node] = previous === NO_PREVIOUS_NODE ? UNSET_FLAGS : scratch[previous];
    }
}

export function remapAxisArrays(arrays: AxisArrays, scratch: Float64Array, previousNodeOf: Int32Array, count: number): void {
    remapColumn(arrays[AXIS_X], scratch, previousNodeOf, count);
    remapColumn(arrays[AXIS_Y], scratch, previousNodeOf, count);
}
