import {signedHeadingOffset} from "../../../../demo/tanks/scripts/directions";
import {circleTouchesBox, driveTick} from "../tankModel";
import type {MovingBox, Pose, TankModel} from "../tankModel";
import type {Obstacles} from "../obstacles";
import type {SeenTank} from "../seen";
import {laneTo, isOnLaneOf} from "./shotLanes";
import type {Lane} from "./shotLanes";
import {RELEASED, TURN_LEFT, TURN_RIGHT} from "./playerPolicy";
import type {PathField} from "./pathField";

export const TurnMode = {
    Hold: "hold",
    TowardAim: "towardAim",
    Left: "left",
    Right: "right",
} as const;

export type TurnMode = typeof TurnMode[keyof typeof TurnMode];

export interface PlanCandidate {
    readonly turnMode: TurnMode;
    readonly drive: number;
}

export interface ShellPath {
    readonly xs: Float64Array;
    readonly ys: Float64Array;
    lastLiveTick: number;
}

export interface PlanSituation {
    readonly own: Pose;
    readonly halfX: number;
    readonly halfY: number;
    readonly protectedTicks: number;
    readonly reloadTicks: number;
    readonly target: MovingBox | undefined;
    readonly targetEntity: number;
    readonly aimDirection: number;
    readonly bots: readonly SeenTank[];
    readonly shellPaths: readonly ShellPath[];
    readonly huntField: PathField | undefined;
}

const SHELL_WATCH_EXTRA_TICKS = 12;

export const PLAN_HORIZON_TICKS = 18;
export const SHELL_WATCH_TICKS = PLAN_HORIZON_TICKS + SHELL_WATCH_EXTRA_TICKS;

const AIM_MARGIN_UNITS = 0.5;
const AIM_MISS_WEIGHT = 1;
const TURN_WEIGHT = 1.5;
const BLOCKED_FIRE_PENALTY = 8;
const HUNT_WEIGHT = 0.3;
const NO_HUNT = 0;
const CLOSE_RANGE_UNITS = 12;
const FAR_RANGE_UNITS = 32;
const RANGE_WEIGHT = 0.4;
const EXPOSED_WEIGHT = 3;
const ON_LANE_WEIGHT = 10;
const SHELL_HIT_PENALTY = 100;
const LATE_SHELL_HIT_PENALTY = 40;
const STUCK_PENALTY = 4;
const STUCK_FRACTION = 0.3;
const KEEP_PLAN_BONUS = 1;
const NO_MISS = 0;
const FIRST_TICK = 1;

export function servoTurn(heading: number, direction: number, deadZoneDirections: number): number {
    const offset = signedHeadingOffset(heading, direction);
    return Math.abs(offset) <= deadZoneDirections ? RELEASED : offset > 0 ? TURN_RIGHT : TURN_LEFT;
}

export function turnOf(mode: TurnMode, heading: number, aimDirection: number, deadZoneDirections: number): number {
    switch (mode) {
        case TurnMode.Hold:
            return RELEASED;
        case TurnMode.TowardAim:
            return servoTurn(heading, aimDirection, deadZoneDirections);
        case TurnMode.Left:
            return TURN_LEFT;
        case TurnMode.Right:
            return TURN_RIGHT;
    }
}

export class PlanScorer {
    private readonly pose: Pose = {x: 0, y: 0, heading: 0};
    private readonly xs = new Float64Array(PLAN_HORIZON_TICKS + FIRST_TICK);
    private readonly ys = new Float64Array(PLAN_HORIZON_TICKS + FIRST_TICK);
    private readonly lane: Lane = {direction: 0, missUnits: 0, distanceUnits: 0};

    public constructor(private readonly model: TankModel, private readonly driveObstacles: Obstacles, private readonly shotObstacles: Obstacles) {
    }

    public get hitToleranceUnits(): number {
        return this.model.shellRadius - AIM_MARGIN_UNITS;
    }

    public score(situation: PlanSituation, candidate: PlanCandidate, previous: PlanCandidate | undefined): number {
        this.simulate(situation, candidate);
        const pose = this.pose;
        let score = this.shellScore(situation) + this.aimScore(situation) + this.dangerScore(situation);
        const expected = Math.abs(candidate.drive) * PLAN_HORIZON_TICKS * this.model.moveUnitsPerTick;
        if (candidate.drive !== RELEASED && Math.hypot(pose.x - situation.own.x, pose.y - situation.own.y) < STUCK_FRACTION * expected) score -= STUCK_PENALTY;
        if (previous !== undefined && previous.turnMode === candidate.turnMode && previous.drive === candidate.drive) score += KEEP_PLAN_BONUS;
        return score;
    }

    private simulate(situation: PlanSituation, candidate: PlanCandidate): void {
        const pose = this.pose, model = this.model;
        pose.x = this.xs[0] = situation.own.x;
        pose.y = this.ys[0] = situation.own.y;
        pose.heading = situation.own.heading;
        for (let tick = FIRST_TICK; tick <= PLAN_HORIZON_TICKS; tick++) {
            driveTick(model, this.driveObstacles, pose, situation.halfX, situation.halfY, turnOf(candidate.turnMode, pose.heading, situation.aimDirection, model.turnDirectionsPerTick), candidate.drive);
            this.xs[tick] = pose.x;
            this.ys[tick] = pose.y;
        }
    }

    private shellScore(situation: PlanSituation): number {
        const radius = this.model.shellRadius;
        let score = 0;
        for (const path of situation.shellPaths) {
            for (let tick = Math.max(FIRST_TICK, situation.protectedTicks + FIRST_TICK); tick <= path.lastLiveTick; tick++) {
                const late = tick > PLAN_HORIZON_TICKS, at = late ? PLAN_HORIZON_TICKS : tick;
                if (!circleTouchesBox(path.xs[tick] - this.xs[at], path.ys[tick] - this.ys[at], situation.halfX, situation.halfY, radius)) continue;
                score -= late ? LATE_SHELL_HIT_PENALTY : SHELL_HIT_PENALTY;
                break;
            }
        }
        return score;
    }

    private aimScore(situation: PlanSituation): number {
        const target = situation.target, pose = this.pose;
        if (target === undefined) return 0;
        const ahead = PLAN_HORIZON_TICKS + Math.hypot(target.x - pose.x, target.y - pose.y) / this.model.shellStepUnits;
        const targetX = target.x + target.vx * ahead, targetY = target.y + target.vy * ahead, lane = laneTo(pose.x, pose.y, targetX, targetY, this.lane);
        const tolerance = target.halfX + this.hitToleranceUnits;
        let score = -AIM_MISS_WEIGHT * Math.max(NO_MISS, lane.missUnits - tolerance) - TURN_WEIGHT * Math.abs(signedHeadingOffset(pose.heading, lane.direction));
        if (!this.shotObstacles.lineClear(pose.x, pose.y, targetX, targetY, this.model.shellRadius)) score -= BLOCKED_FIRE_PENALTY + this.huntPenalty(situation.huntField);
        if (lane.distanceUnits < CLOSE_RANGE_UNITS) score -= RANGE_WEIGHT * (CLOSE_RANGE_UNITS - lane.distanceUnits);
        else if (lane.distanceUnits > FAR_RANGE_UNITS) score -= RANGE_WEIGHT * (lane.distanceUnits - FAR_RANGE_UNITS);
        return score;
    }

    private huntPenalty(field: PathField | undefined): number {
        const units = field === undefined ? Number.POSITIVE_INFINITY : field.unitsFrom(this.pose.x, this.pose.y);
        return Number.isFinite(units) ? HUNT_WEIGHT * units : NO_HUNT;
    }

    private dangerScore(situation: PlanSituation): number {
        const pose = this.pose, model = this.model, range = model.shellStepUnits * model.shellLifetimeTicks, ready = situation.reloadTicks <= PLAN_HORIZON_TICKS;
        let score = 0;
        for (const bot of situation.bots) {
            if (!bot.alive || !this.shotObstacles.lineClear(bot.x, bot.y, pose.x, pose.y, model.shellRadius)) continue;
            const isTarget = bot.entity === situation.targetEntity;
            if (!isTarget) score -= EXPOSED_WEIGHT;
            if ((!isTarget || !ready) && isOnLaneOf(bot, pose.x, pose.y, situation.halfX + this.hitToleranceUnits, range)) score -= ON_LANE_WEIGHT;
        }
        return score;
    }
}
