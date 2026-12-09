import {NO_BLOCK} from "../../../demo/tanks/scripts/arenaBlocks";
import {directionIndexOf, directionXOf, directionYOf} from "../../../demo/tanks/scripts/directions";
import {circleTouchesBox} from "./tankModel";
import type {MovingBox, Pose, TankModel} from "./tankModel";
import type {Obstacles} from "./obstacles";

const NO_WALL_HITS = 0;

export class ShellTrack {
    public x = 0;
    public y = 0;
    public stepX = 0;
    public stepY = 0;
    public wallHits = 0;
    public live = false;

    public start(x: number, y: number, stepX: number, stepY: number, wallHits: number): void {
        this.x = x;
        this.y = y;
        this.stepX = stepX;
        this.stepY = stepY;
        this.wallHits = wallHits;
        this.live = true;
    }

    public fire(model: TankModel, pose: Pose): void {
        const direction = directionIndexOf(pose.heading), directionX = directionXOf(direction), directionY = directionYOf(direction);
        this.start(pose.x + directionX * model.barrelUnits, pose.y + directionY * model.barrelUnits, directionX * model.shellStepUnits, directionY * model.shellStepUnits, NO_WALL_HITS);
    }

    public step(model: TankModel, obstacles: Obstacles): void {
        if (!this.live) return;
        const blocks = obstacles.blocks, radius = model.shellRadius, x = this.x + this.stepX, y = this.y + this.stepY;
        if (blocks.blockOverlapping(x, y, radius, radius) === NO_BLOCK) {
            this.x = x;
            this.y = y;
            for (const box of obstacles.boxes) if (circleTouchesBox(x - box.x, y - box.y, box.halfX, box.halfY, radius)) this.live = false;
            return;
        }
        const blockedInX = blocks.blockOverlapping(x, this.y, radius, radius) !== NO_BLOCK;
        const blockedInY = blocks.blockOverlapping(this.x, y, radius, radius) !== NO_BLOCK;
        if (blockedInX || !blockedInY) this.stepX = -this.stepX;
        if (blockedInY || !blockedInX) this.stepY = -this.stepY;
        this.wallHits++;
        if (this.wallHits > model.wallBounces) this.live = false;
    }

    public touches(model: TankModel, box: MovingBox, ticksAhead: number): boolean {
        return this.live && circleTouchesBox(this.x - (box.x + box.vx * ticksAhead), this.y - (box.y + box.vy * ticksAhead), box.halfX, box.halfY, model.shellRadius);
    }
}
