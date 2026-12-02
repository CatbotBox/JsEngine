const ROTATION_X = 0;
const ROTATION_Y = 1;
const ROTATION_Z = 2;
const ROTATION_W = 3;

export function turnRotationAt(rotations: Float32Array, offset: number, halfAngleX: number, halfAngleY: number, halfAngleZ: number): void {
    const qx = rotations[offset + ROTATION_X], qy = rotations[offset + ROTATION_Y], qz = rotations[offset + ROTATION_Z], qw = rotations[offset + ROTATION_W];
    const x = qx + halfAngleX * qw + halfAngleY * qz - halfAngleZ * qy;
    const y = qy - halfAngleX * qz + halfAngleY * qw + halfAngleZ * qx;
    const z = qz + halfAngleX * qy - halfAngleY * qx + halfAngleZ * qw;
    const w = qw - halfAngleX * qx - halfAngleY * qy - halfAngleZ * qz;
    const length = Math.sqrt(x * x + y * y + z * z + w * w);
    rotations[offset + ROTATION_X] = x / length;
    rotations[offset + ROTATION_Y] = y / length;
    rotations[offset + ROTATION_Z] = z / length;
    rotations[offset + ROTATION_W] = w / length;
}
