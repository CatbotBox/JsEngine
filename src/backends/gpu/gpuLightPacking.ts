export const FLOAT_BYTES = 4;
export const VEC4_FLOATS = 4;
export const VEC4_W = 3;
export const MAT3_COLUMNS = 3;

export const LIGHTS_AMBIENT_OFFSET = 0;
export const LIGHTS_COUNT_OFFSET = LIGHTS_AMBIENT_OFFSET + VEC4_FLOATS;
export const LIGHTS_LIT_OFFSET = LIGHTS_COUNT_OFFSET + 1;
export const LIGHTS_HEMISPHERE_GRADIENT_OFFSET = LIGHTS_COUNT_OFFSET + VEC4_FLOATS;
export const LIGHTS_HEADER_FLOATS = LIGHTS_HEMISPHERE_GRADIENT_OFFSET + MAT3_COLUMNS * VEC4_FLOATS;

export const LIGHT_VECTOR_OFFSET = 0;
export const LIGHT_COLOR_OFFSET = LIGHT_VECTOR_OFFSET + VEC4_FLOATS;
export const LIGHT_KIND_OFFSET = LIGHT_COLOR_OFFSET + VEC4_FLOATS;
export const LIGHT_RANGE_SQUARED_OFFSET = LIGHT_KIND_OFFSET + 1;
export const LIGHT_SHADOW_MAP_OFFSET = LIGHT_RANGE_SQUARED_OFFSET + 1;
export const LIGHT_DIRECTION_OFFSET = LIGHT_KIND_OFFSET + VEC4_FLOATS;
export const LIGHT_AXIS_X_OFFSET = LIGHT_DIRECTION_OFFSET + VEC4_FLOATS;
export const LIGHT_EXTENT_X_OFFSET = LIGHT_AXIS_X_OFFSET + VEC4_W;
export const LIGHT_AXIS_Y_OFFSET = LIGHT_AXIS_X_OFFSET + VEC4_FLOATS;
export const LIGHT_EXTENT_Y_OFFSET = LIGHT_AXIS_Y_OFFSET + VEC4_W;
export const LIGHT_SHAPE_OFFSET = LIGHT_AXIS_Y_OFFSET + VEC4_FLOATS;
export const LIGHT_RADIUS_OFFSET = LIGHT_SHAPE_OFFSET;
export const LIGHT_CONE_COS_OUTER_OFFSET = LIGHT_SHAPE_OFFSET + 1;
export const LIGHT_CONE_SCALE_OFFSET = LIGHT_SHAPE_OFFSET + 2;
export const LIGHT_STRIDE_FLOATS = LIGHT_SHAPE_OFFSET + VEC4_FLOATS;

export const MIN_PACKED_LIGHTS = 1;
const INITIAL_LIGHT_CAPACITY = 8;
const GROWTH_FACTOR = 2;
export const LIGHTS_LIT = 1;
export const LIGHTS_UNLIT = 0;
export const NO_SHADOW_MAP_SLOT = -1;

function floatsFor(lightCapacity: number): number {
    return LIGHTS_HEADER_FLOATS + Math.max(MIN_PACKED_LIGHTS, lightCapacity) * LIGHT_STRIDE_FLOATS;
}

export class GpuLightPacking {
    private _data: Float32Array;
    private _words: Uint32Array;
    private _count = 0;

    public constructor(initialCapacity: number = INITIAL_LIGHT_CAPACITY) {
        this._data = new Float32Array(floatsFor(initialCapacity));
        this._words = new Uint32Array(this._data.buffer);
    }

    public get data(): Float32Array {
        return this._data;
    }

    public get words(): Uint32Array {
        return this._words;
    }

    public get capacity(): number {
        return (this._data.length - LIGHTS_HEADER_FLOATS) / LIGHT_STRIDE_FLOATS;
    }

    public get count(): number {
        return this._count;
    }

    public get usedFloats(): number {
        return floatsFor(this._count);
    }

    public begin(count: number): void {
        this._count = count;
        if (count <= this.capacity) {
            this._data.fill(0, 0, this.usedFloats);
            return;
        }
        let capacity = this.capacity;
        while (capacity < count) capacity *= GROWTH_FACTOR;
        this._data = new Float32Array(floatsFor(capacity));
        this._words = new Uint32Array(this._data.buffer);
    }
}

export function assignLightShadowMap(out: GpuLightPacking, lightIndex: number, slot: number): void {
    out.data[LIGHTS_HEADER_FLOATS + lightIndex * LIGHT_STRIDE_FLOATS + LIGHT_SHADOW_MAP_OFFSET] = slot;
}
