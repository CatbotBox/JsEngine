import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {AngularVelocity} from "./angularVelocity";
import {turnRotationAt} from "./turnRotation";
import {Velocity} from "./velocity";

const STILL_UNITS_PER_SECOND = 0;
const NO_TURN_RADIANS = 0;
const POSITION_STRIDE = LocalPosition.f32Width;
const ROTATION_STRIDE = LocalRotation.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const POSITION_Z = 2;

export const MOVE_STREAM = {read: {velocity: Velocity}, write: {position: LocalPosition}};
export const SPIN_STREAM = {read: {angular: AngularVelocity}, write: {rotation: LocalRotation}};

export type MoveSpan = ColumnSpan<"velocity" | "position">;
export type SpinSpan = ColumnSpan<"angular" | "rotation">;

export function moveSpan(span: MoveSpan, stepSeconds: number): typeof Unchanged | undefined {
    const positions = span.cols.position!, velocities = span.stores.velocity!;
    let moved = false;
    for (let i = span.start; i < span.end; i++) {
        const velocity = velocities.get(i) as Velocity;
        const x = velocity.xUnitsPerSecond, y = velocity.yUnitsPerSecond, z = velocity.zUnitsPerSecond;
        if (x === STILL_UNITS_PER_SECOND && y === STILL_UNITS_PER_SECOND && z === STILL_UNITS_PER_SECOND) continue;
        moved = true;
        const p = i * POSITION_STRIDE;
        positions[p + POSITION_X] += x * stepSeconds;
        positions[p + POSITION_Y] += y * stepSeconds;
        positions[p + POSITION_Z] += z * stepSeconds;
    }
    return moved ? undefined : Unchanged;
}

export function spinSpan(span: SpinSpan, halfStepSeconds: number): typeof Unchanged | undefined {
    const rotations = span.cols.rotation!, angulars = span.stores.angular!;
    let turned = false;
    for (let i = span.start; i < span.end; i++) {
        const angular = angulars.get(i) as AngularVelocity;
        const wx = angular.xRadiansPerSecond * halfStepSeconds, wy = angular.yRadiansPerSecond * halfStepSeconds, wz = angular.zRadiansPerSecond * halfStepSeconds;
        if (wx === NO_TURN_RADIANS && wy === NO_TURN_RADIANS && wz === NO_TURN_RADIANS) continue;
        turned = true;
        turnRotationAt(rotations, i * ROTATION_STRIDE, wx, wy, wz);
    }
    return turned ? undefined : Unchanged;
}
