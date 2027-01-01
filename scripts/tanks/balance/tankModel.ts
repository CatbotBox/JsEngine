import {MS_PER_SECOND} from "../../../src/engine/math/units";
import type {TanksConfig} from "../../../demo/tanks/generated/resources";
import {directionIndexOf, directionXOf, directionYOf, wrappedHeading} from "../../../demo/tanks/scripts/directions";
import type {Obstacles} from "./obstacles";

export interface Pose {
    x: number;
    y: number;
    heading: number;
}

export interface MovingBox {
    x: number;
    y: number;
    vx: number;
    vy: number;
    halfX: number;
    halfY: number;
}

const NO_GAP = 0;
const STILL = 0;

export function circleTouchesBox(dx: number, dy: number, halfX: number, halfY: number, radius: number): boolean {
    const gapX = Math.max(Math.abs(dx) - halfX, NO_GAP), gapY = Math.max(Math.abs(dy) - halfY, NO_GAP);
    return gapX * gapX + gapY * gapY < radius * radius;
}

export class TankModel {
    public readonly moveUnitsPerTick: number;
    public readonly turnDirectionsPerTick: number;
    public readonly shellStepUnits: number;
    public readonly shellLifetimeTicks: number;
    public readonly shellRadius: number;
    public readonly barrelUnits: number;
    public readonly wallBounces: number;

    public constructor(config: TanksConfig, tickMs: number) {
        const tickSeconds = tickMs / MS_PER_SECOND;
        this.moveUnitsPerTick = config.tank.moveSpeedUnitsPerSecond * tickSeconds;
        this.turnDirectionsPerTick = config.tank.turnDirectionsPerSecond * tickSeconds;
        this.shellStepUnits = config.shell.speedUnitsPerSecond * tickSeconds;
        this.shellLifetimeTicks = Math.round(config.shell.lifetimeMs / tickMs);
        this.shellRadius = config.shell.radiusUnits;
        this.barrelUnits = config.tank.barrelLengthUnits;
        this.wallBounces = config.shell.wallBounces;
    }
}

export function driveTick(model: TankModel, obstacles: Obstacles, pose: Pose, halfX: number, halfY: number, turn: number, drive: number): void {
    pose.heading = wrappedHeading(pose.heading + turn * model.turnDirectionsPerTick);
    if (drive === STILL) return;
    const direction = directionIndexOf(pose.heading), distance = drive * model.moveUnitsPerTick;
    const x = pose.x + directionXOf(direction) * distance, y = pose.y + directionYOf(direction) * distance;
    if (!obstacles.blocked(x, pose.y, halfX, halfY)) pose.x = x;
    if (!obstacles.blocked(pose.x, y, halfX, halfY)) pose.y = y;
}
