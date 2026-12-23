import {MAT4_FLOATS} from "../../../math/mat4Layout";
import {asFloat32Array} from "../../../math/types/vec";
import type {ReadonlyVec16} from "../../../math/types/vec";
import {sameValues} from "./drawnValues";

const MATRIX_START = 0;

export class DrawnCamera {
    private readonly _matrix = new Float32Array(MAT4_FLOATS);
    private _fieldOfViewRadians = Number.NaN;
    private _rasterPixelHeightPerWidth = Number.NaN;

    public remember(matrix: ReadonlyVec16, fieldOfViewRadians: number, rasterPixelHeightPerWidth: number): void {
        this._matrix.set(asFloat32Array(matrix));
        this._fieldOfViewRadians = fieldOfViewRadians;
        this._rasterPixelHeightPerWidth = rasterPixelHeightPerWidth;
    }

    public drawsSame(matrix: ReadonlyVec16, fieldOfViewRadians: number, rasterPixelHeightPerWidth: number): boolean {
        return fieldOfViewRadians === this._fieldOfViewRadians && rasterPixelHeightPerWidth === this._rasterPixelHeightPerWidth
            && sameValues(asFloat32Array(matrix), MATRIX_START, this._matrix, MATRIX_START, MAT4_FLOATS);
    }
}
