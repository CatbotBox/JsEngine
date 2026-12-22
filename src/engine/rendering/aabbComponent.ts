import {Component} from "../core";
import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../datatypes/aabb";
import type {F32Backed} from "../core/componentType";

export abstract class AABBComponent extends Component implements F32Backed {
    static readonly f32Width = AABB_STRIDE;

    protected _values: Float32Array = new Float32Array(AABB_STRIDE);

    get xMin(): number {
        return this._values[AABB_MIN_X];
    }

    set xMin(value: number) {
        this._values[AABB_MIN_X] = value;
    }

    get yMin(): number {
        return this._values[AABB_MIN_Y];
    }

    set yMin(value: number) {
        this._values[AABB_MIN_Y] = value;
    }

    get zMin(): number {
        return this._values[AABB_MIN_Z];
    }

    set zMin(value: number) {
        this._values[AABB_MIN_Z] = value;
    }

    get xMax(): number {
        return this._values[AABB_MAX_X];
    }

    set xMax(value: number) {
        this._values[AABB_MAX_X] = value;
    }

    get yMax(): number {
        return this._values[AABB_MAX_Y];
    }

    set yMax(value: number) {
        this._values[AABB_MAX_Y] = value;
    }

    get zMax(): number {
        return this._values[AABB_MAX_Z];
    }

    set zMax(value: number) {
        this._values[AABB_MAX_Z] = value;
    }

    writeF32(dst: Float32Array, offset: number): void {
        dst.set(this._values, offset);
    }

    bindF32(rowView: Float32Array): void {
        this._values = rowView;
    }

    detachF32(): void {
        this._values = this._values.slice();
    }
}
