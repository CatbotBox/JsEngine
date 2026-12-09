import {HALF} from "../../math/units";
import {ExactRotations} from "./exactRotations";
const INITIAL_SLOT_CAPACITY = 256;
const GROWTH_FACTOR = 2;
const TWICE = 2;
const NO_MOVE = 0;
const NO_TURN = 0;
const NO_ARM = 0;
const IDENTITY_W = 1;
const FIRST_SLOT = 0;
const X = 0, Y = 1, Z = 2, W = 3;

export function offsetAlong(positionX: number, positionY: number, positionZ: number, qx: number, qy: number, qz: number, qw: number,
                            armX: number, armY: number, armZ: number, nx: number, ny: number, nz: number): number {
    const tx = TWICE * (qy * armZ - qz * armY), ty = TWICE * (qz * armX - qx * armZ), tz = TWICE * (qx * armY - qy * armX);
    const turnX = qw * tx + qy * tz - qz * ty, turnY = qw * ty + qz * tx - qx * tz, turnZ = qw * tz + qx * ty - qy * tx;
    return (positionX + turnX) * nx + (positionY + turnY) * ny + (positionZ + turnZ) * nz;
}

function roundsAwayInFloat32(turned: number, stored: number): boolean {
    return turned !== stored && Math.fround(turned) === stored;
}

export class BodyDeltas {
    public positionX: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public positionY: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public positionZ: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public rotationX: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public rotationY: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public rotationZ: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    public rotationW: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY).fill(IDENTITY_W);
    private readonly exactRotations = new ExactRotations();
    private turnedX = NO_TURN;
    private turnedY = NO_TURN;
    private turnedZ = NO_TURN;
    private turnedW = IDENTITY_W;

    public reset(slotEnd: number): void {
        if (slotEnd > this.positionX.length) this.grow(Math.max(slotEnd, this.positionX.length * GROWTH_FACTOR));
        this.exactRotations.ensureCapacity(slotEnd);
        this.positionX.fill(NO_MOVE, FIRST_SLOT, slotEnd);
        this.positionY.fill(NO_MOVE, FIRST_SLOT, slotEnd);
        this.positionZ.fill(NO_MOVE, FIRST_SLOT, slotEnd);
        this.rotationX.fill(NO_TURN, FIRST_SLOT, slotEnd);
        this.rotationY.fill(NO_TURN, FIRST_SLOT, slotEnd);
        this.rotationZ.fill(NO_TURN, FIRST_SLOT, slotEnd);
        this.rotationW.fill(IDENTITY_W, FIRST_SLOT, slotEnd);
    }

    public move(slot: number, x: number, y: number, z: number): void {
        this.positionX[slot] += x;
        this.positionY[slot] += y;
        this.positionZ[slot] += z;
    }

    public turn(slot: number, angleX: number, angleY: number, angleZ: number): void {
        const hx = HALF * angleX, hy = HALF * angleY, hz = HALF * angleZ;
        const qx = this.rotationX[slot], qy = this.rotationY[slot], qz = this.rotationZ[slot], qw = this.rotationW[slot];
        const x = qx + hx * qw + hy * qz - hz * qy;
        const y = qy - hx * qz + hy * qw + hz * qx;
        const z = qz + hx * qy - hy * qx + hz * qw;
        const w = qw - hx * qx - hy * qy - hz * qz;
        const length = Math.sqrt(x * x + y * y + z * z + w * w);
        this.rotationX[slot] = x / length;
        this.rotationY[slot] = y / length;
        this.rotationZ[slot] = z / length;
        this.rotationW[slot] = w / length;
    }

    public moveAt(slot: number, armX: number, armY: number, armZ: number, positions: Float32Array, offset: number): boolean {
        let x = this.positionX[slot], y = this.positionY[slot], z = this.positionZ[slot];
        if (armX !== NO_ARM || armY !== NO_ARM || armZ !== NO_ARM) {
            const qx = this.rotationX[slot], qy = this.rotationY[slot], qz = this.rotationZ[slot], qw = this.rotationW[slot];
            const tx = TWICE * (qy * armZ - qz * armY), ty = TWICE * (qz * armX - qx * armZ), tz = TWICE * (qx * armY - qy * armX);
            x += qw * tx + qy * tz - qz * ty;
            y += qw * ty + qz * tx - qx * tz;
            z += qw * tz + qx * ty - qy * tx;
        }
        if (x === NO_MOVE && y === NO_MOVE && z === NO_MOVE) return false;
        positions[offset + X] += x;
        positions[offset + Y] += y;
        positions[offset + Z] += z;
        return true;
    }

    public turnAt(slot: number, rotations: Float32Array, offset: number): boolean {
        const dx = this.rotationX[slot], dy = this.rotationY[slot], dz = this.rotationZ[slot], dw = this.rotationW[slot];
        if (dx === NO_TURN && dy === NO_TURN && dz === NO_TURN) return false;
        const storedX = rotations[offset + X], storedY = rotations[offset + Y], storedZ = rotations[offset + Z], storedW = rotations[offset + W];
        this.turnFrom(slot, storedX, storedY, storedZ, storedW);
        if (!this.turnedRoundsAwayFrom(storedX, storedY, storedZ, storedW)) {
            rotations[offset + X] = this.turnedX;
            rotations[offset + Y] = this.turnedY;
            rotations[offset + Z] = this.turnedZ;
            rotations[offset + W] = this.turnedW;
            return true;
        }
        const exact = this.exactRotations;
        if (exact.isLastWrittenAt(slot, rotations, offset)) this.turnFrom(slot, exact.x(slot), exact.y(slot), exact.z(slot), exact.w(slot));
        exact.writeAt(slot, this.turnedX, this.turnedY, this.turnedZ, this.turnedW, rotations, offset);
        return true;
    }

    private turnedRoundsAwayFrom(storedX: number, storedY: number, storedZ: number, storedW: number): boolean {
        return roundsAwayInFloat32(this.turnedX, storedX) || roundsAwayInFloat32(this.turnedY, storedY)
            || roundsAwayInFloat32(this.turnedZ, storedZ) || roundsAwayInFloat32(this.turnedW, storedW);
    }

    private turnFrom(slot: number, qx: number, qy: number, qz: number, qw: number): void {
        const dx = this.rotationX[slot], dy = this.rotationY[slot], dz = this.rotationZ[slot], dw = this.rotationW[slot];
        const x = dw * qx + dx * qw + dy * qz - dz * qy;
        const y = dw * qy - dx * qz + dy * qw + dz * qx;
        const z = dw * qz + dx * qy - dy * qx + dz * qw;
        const w = dw * qw - dx * qx - dy * qy - dz * qz;
        const length = Math.sqrt(x * x + y * y + z * z + w * w);
        this.turnedX = x / length;
        this.turnedY = y / length;
        this.turnedZ = z / length;
        this.turnedW = w / length;
    }

    private grow(capacity: number): void {
        this.positionX = new Float64Array(capacity);
        this.positionY = new Float64Array(capacity);
        this.positionZ = new Float64Array(capacity);
        this.rotationX = new Float64Array(capacity);
        this.rotationY = new Float64Array(capacity);
        this.rotationZ = new Float64Array(capacity);
        this.rotationW = new Float64Array(capacity);
    }
}
