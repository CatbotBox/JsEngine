import {FULL_TURN_RAD} from "../../../../src/engine/math";
import {DIRECTIONS, directionIndexOf, directionXOf, directionYOf, headingToward} from "../../../../demo/tanks/scripts/directions";
import type {MovingBox, Pose, TankModel} from "../tankModel";
import type {Obstacles} from "../obstacles";
import type {ShellTrack} from "../shellTrack";

export interface Lane {
    direction: number;
    missUnits: number;
    distanceUnits: number;
}

const RAD_PER_DIRECTION = FULL_TURN_RAD / DIRECTIONS;
const FIRST_FLIGHT_TICK = 1;
const IN_FRONT = 0;

export function laneTo(fromX: number, fromY: number, toX: number, toY: number, into: Lane): Lane {
    const dx = toX - fromX, dy = toY - fromY, bearing = headingToward(dx, dy), direction = directionIndexOf(bearing);
    into.direction = direction;
    into.distanceUnits = Math.hypot(dx, dy);
    into.missUnits = into.distanceUnits * Math.abs(Math.sin((bearing - direction) * RAD_PER_DIRECTION));
    return into;
}

export function isOnLaneOf(shooter: Readonly<Pose>, x: number, y: number, hitHalfUnits: number, rangeUnits: number): boolean {
    const direction = directionIndexOf(shooter.heading), directionX = directionXOf(direction), directionY = directionYOf(direction);
    const dx = x - shooter.x, dy = y - shooter.y, along = dx * directionX + dy * directionY;
    if (along <= IN_FRONT || along > rangeUnits) return false;
    return Math.abs(dx * directionY - dy * directionX) < hitHalfUnits;
}

export function shotHitsAny(model: TankModel, obstacles: Obstacles, pose: Readonly<Pose>, targets: readonly MovingBox[], track: ShellTrack): boolean {
    if (targets.length === 0) return false;
    track.fire(model, pose);
    for (let tick = FIRST_FLIGHT_TICK; tick <= model.shellLifetimeTicks && track.live; tick++) {
        track.step(model, obstacles);
        for (const target of targets) if (track.touches(model, target, tick)) return true;
    }
    return false;
}

export function flightTicksOver(model: TankModel, distanceUnits: number): number {
    return distanceUnits / model.shellStepUnits;
}
