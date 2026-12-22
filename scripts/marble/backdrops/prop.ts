import {Shape} from "./shapes";
import {Material} from "./surface";

export interface Placement {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw?: number;
    readonly pitch?: number;
    readonly roll?: number;
    readonly shadow?: ShadowCasting;
}

export enum ShadowCasting {
    Solid,
    None,
}

const DEGREES = Math.PI / 180;
const AXES = 3;

export class Prop {
    public readonly axes: Float64Array;
    public readonly low: readonly number[];
    public readonly high: readonly number[];
    public readonly castsShadow: boolean;

    public constructor(public readonly shape: Shape, public readonly material: Material, public readonly at: Placement) {
        this.axes = rotationOf(at);
        const center = [at.x, at.y, at.z];
        const reach = center.map((_, axis) =>
            Math.abs(this.axes[axis]) * shape.halfX + Math.abs(this.axes[AXES + axis]) * shape.halfY + Math.abs(this.axes[2 * AXES + axis]) * shape.halfZ);
        this.low = center.map((value, axis) => value - reach[axis]);
        this.high = center.map((value, axis) => value + reach[axis]);
        this.castsShadow = at.shadow !== ShadowCasting.None;
    }
}

function rotationOf(at: Placement): Float64Array {
    const yaw = (at.yaw ?? 0) * DEGREES, pitch = (at.pitch ?? 0) * DEGREES, roll = (at.roll ?? 0) * DEGREES;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    return Float64Array.of(
        cy * cr + sy * sp * sr, cp * sr, cy * sp * sr - sy * cr,
        sy * sp * cr - cy * sr, cp * cr, sy * sr + cy * sp * cr,
        sy * cp, -sp, cy * cp,
    );
}
