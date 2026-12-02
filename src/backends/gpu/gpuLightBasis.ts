const UP_REFERENCE_MAX_COSINE = 0.99;

export const BASIS_RIGHT_OFFSET = 0;
export const BASIS_UP_OFFSET = 3;
export const BASIS_FORWARD_OFFSET = 6;
export const BASIS_FLOATS = 9;

export function writeLightBasis(out: Float64Array, forwardX: number, forwardY: number, forwardZ: number): void {
    const upReferenceIsY = Math.abs(forwardY) <= UP_REFERENCE_MAX_COSINE;
    const referenceY = upReferenceIsY ? 1 : 0, referenceZ = upReferenceIsY ? 0 : 1;
    let rightX = referenceY * forwardZ - referenceZ * forwardY;
    let rightY = referenceZ * forwardX;
    let rightZ = -referenceY * forwardX;
    const rightLength = Math.hypot(rightX, rightY, rightZ);
    rightX /= rightLength;
    rightY /= rightLength;
    rightZ /= rightLength;
    out[BASIS_RIGHT_OFFSET] = rightX;
    out[BASIS_RIGHT_OFFSET + 1] = rightY;
    out[BASIS_RIGHT_OFFSET + 2] = rightZ;
    out[BASIS_UP_OFFSET] = forwardY * rightZ - forwardZ * rightY;
    out[BASIS_UP_OFFSET + 1] = forwardZ * rightX - forwardX * rightZ;
    out[BASIS_UP_OFFSET + 2] = forwardX * rightY - forwardY * rightX;
    out[BASIS_FORWARD_OFFSET] = forwardX;
    out[BASIS_FORWARD_OFFSET + 1] = forwardY;
    out[BASIS_FORWARD_OFFSET + 2] = forwardZ;
}
