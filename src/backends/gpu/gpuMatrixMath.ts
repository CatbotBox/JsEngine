import {MAT4_ELEMENT} from "../../engine/math/mat4Layout";

const MAT4_SIDE = 4;

export function largestAxisScaleOf(m: Float64Array): number {
    return Math.max(
        Math.hypot(m[MAT4_ELEMENT.m00], m[MAT4_ELEMENT.m10], m[MAT4_ELEMENT.m20]),
        Math.hypot(m[MAT4_ELEMENT.m01], m[MAT4_ELEMENT.m11], m[MAT4_ELEMENT.m21]),
        Math.hypot(m[MAT4_ELEMENT.m02], m[MAT4_ELEMENT.m12], m[MAT4_ELEMENT.m22]),
    );
}

export function multiplyInto(out: Float32Array, a: Float64Array, b: Float64Array): void {
    for (let column = 0; column < MAT4_SIDE; column++) {
        for (let row = 0; row < MAT4_SIDE; row++) {
            let sum = 0;
            for (let k = 0; k < MAT4_SIDE; k++) sum += a[k * MAT4_SIDE + row] * b[column * MAT4_SIDE + k];
            out[column * MAT4_SIDE + row] = sum;
        }
    }
}
