import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {HALF, MS_PER_SECOND} from "../math/units";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {PathFollower} from "./pathFollower";
import {PathGrid} from "./pathGrid";
import {setWaypoint} from "./waypoint";

const ASK_STEPS = 12;
const ARRIVED_STEPS = 0.1;
const STILL = 0;
const WHOLE_LEG = 1;
const FOLLOWER_ROWS = {read: {position: LocalPosition}, write: {follower: PathFollower, velocity: Velocity}};

export class PathFollowSystem extends System {
    private readonly _followers = this.createEntityQuery([PathFollower, LocalPosition, Velocity]);
    private readonly _grids = this.createEntityQuery([PathGrid]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [MotionSystem];
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this._followers);
    }

    onUpdate(): void {
        const grid = this._grids.tryGetSingleton({grid: PathGrid})?.grid as PathGrid | undefined, stepSeconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        if (grid === undefined) throw new Error("PathFollower needs exactly one PathGrid in the scene");
        let turn = this.world.time.tickCount;
        this._followers.stream(FOLLOWER_ROWS).consume(({follower, position, velocity}) => {
            this.walk(grid, follower, position.x, position.y, velocity, stepSeconds, turn++ % ASK_STEPS === 0);
        });
    }

    private walk(grid: PathGrid, follower: PathFollower, x: number, y: number, velocity: Velocity, stepSeconds: number, isItsTurn: boolean): void {
        const {waypoint} = follower, stepUnits = follower.speedUnitsPerSecond * stepSeconds;
        const waypointUnits = follower.hasWaypoint ? distanceBetween(x, y, waypoint.x, waypoint.y) : Infinity, turnsNow = waypointUnits <= stepUnits;
        const turnX = turnsNow ? waypoint.x : x, turnY = turnsNow ? waypoint.y : y;
        if (follower.isWalking && this.needsWaypoint(grid, follower, x, y, turnsNow, isItsTurn)) {
            if (this.hasArrived(follower, waypointUnits, stepUnits)) follower.stop();
            else if (turnsNow && waypoint.behindCorner !== undefined) setWaypoint(waypoint, waypoint.behindCorner.x, waypoint.behindCorner.y);
            else this.ask(grid, follower, turnX, turnY);
        }
        if (!follower.isWalking || !follower.hasWaypoint || stepSeconds === 0) {
            velocity.xUnitsPerSecond = velocity.yUnitsPerSecond = STILL;
            return;
        }
        const legUnits = distanceBetween(turnX, turnY, waypoint.x, waypoint.y), leftUnits = turnsNow ? stepUnits - waypointUnits : stepUnits;
        const walked = legUnits <= leftUnits ? WHOLE_LEG : leftUnits / legUnits;
        velocity.xUnitsPerSecond = (turnX + (waypoint.x - turnX) * walked - x) / stepSeconds;
        velocity.yUnitsPerSecond = (turnY + (waypoint.y - turnY) * walked - y) / stepSeconds;
    }

    private needsWaypoint(grid: PathGrid, follower: PathFollower, x: number, y: number, turnsNow: boolean, isItsTurn: boolean): boolean {
        const {waypoint} = follower;
        if (this.hasNewTarget(grid, follower)) return true;
        if (follower.isWaiting) return isItsTurn;
        return turnsNow || (isItsTurn && !grid.isWayClear(x, y, waypoint.x, waypoint.y, follower.radiusUnits));
    }

    private hasNewTarget(grid: PathGrid, {targetX, targetY, askedX, askedY}: PathFollower): boolean {
        return distanceBetween(targetX, targetY, askedX, askedY) > grid.cellUnits * HALF;
    }

    private hasArrived({isWaiting, waypoint, targetX, targetY, askedX, askedY}: PathFollower, waypointUnits: number, stepUnits: number): boolean {
        return !isWaiting && waypoint.endsPath === true && targetX === askedX && targetY === askedY && waypointUnits <= stepUnits * ARRIVED_STEPS;
    }

    private ask(grid: PathGrid, follower: PathFollower, x: number, y: number): void {
        const {targetX, targetY} = follower;
        follower.askedX = targetX;
        follower.askedY = targetY;
        follower.isWaiting = !grid.waypointToward(x, y, targetX, targetY, follower.radiusUnits, follower.waypoint);
        follower.hasWaypoint ||= !follower.isWaiting;
    }
}

function distanceBetween(x: number, y: number, otherX: number, otherY: number): number {
    const dx = otherX - x, dy = otherY - y;
    return Math.sqrt(dx * dx + dy * dy);
}

export const PATH_FOLLOW_SYSTEMS: readonly SystemCtor<System>[] = [PathFollowSystem];
