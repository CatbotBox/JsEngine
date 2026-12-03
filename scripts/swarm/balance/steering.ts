import {MS_PER_SECOND} from "../../../src/engine/math/units";
import {ThreatKind} from "./threatField";
import type {BotView} from "./threatField";

export const STAY = -1;
export const OCTANTS = 8;

const OCTANT_RAD = Math.PI / 4;
export const OCTANT_X = Array.from({length: OCTANTS}, (_, octant) => Math.cos(octant * OCTANT_RAD));
export const OCTANT_Y = Array.from({length: OCTANTS}, (_, octant) => Math.sin(octant * OCTANT_RAD));
const STILL = 0;
const AWARENESS_UNITS = 34;
const HORIZON_S = [0.1, 0.2, 0.35, 0.55, 0.8];
const HORIZON_WEIGHT = [1, 0.9, 0.7, 0.45, 0.25];
const LONGEST_HORIZON_S = HORIZON_S[HORIZON_S.length - 1];
const IMMINENT_SAMPLES = 2;
const COMFORT_GAP_UNITS = 5;
const HIT_PENALTY = 60;
const NEAR_PENALTY = 6;
const NEAR_CAP = 3;
const CLOSEST_WEIGHT = 4;
const AWAY_GAP_FLOOR_UNITS = 1;
const DESIRE_WEIGHT = 3;
const WALL_MARGIN_UNITS = 20;
const WALL_PUSH = 2;
const WALL_PENALTY = 20;
const CENTRE_PULL_PER_UNIT = 0.012;
const CIRCLING_WEIGHT = 0.35;
const KEEP_DIRECTION_BONUS = 0.4;
const BOSS_PREFERRED_DISTANCE_UNITS = 24;
const BOSS_STRAFE_WEIGHT = 0.6;
const BOSS_RADIAL_WEIGHT = 0.8;
const STRAFE_FLIP_WALL_UNITS = 6;
const NO_INDEX = -1;
const HUNT_MAX_THREATS = 4;
const HUNT_DISTANCE_UNITS = 16;
const HUNT_WEIGHT = 1;

export function clampedTo(value: number, limit: number): number {
    return Math.min(limit, Math.max(-limit, value));
}

function wallPush(position: number, limit: number): number {
    const fromPositive = limit - position, fromNegative = position + limit;
    let push = 0;
    if (fromPositive < WALL_MARGIN_UNITS) push -= WALL_PUSH * (1 - fromPositive / WALL_MARGIN_UNITS);
    if (fromNegative < WALL_MARGIN_UNITS) push += WALL_PUSH * (1 - fromNegative / WALL_MARGIN_UNITS);
    return push;
}

export interface SteeringStart {
    readonly x: number;
    readonly y: number;
    readonly leadMs: number;
}

export class Steering {
    public readonly nearby: number[] = [];
    public nearestEnemy = NO_INDEX;
    public nearestBoss = NO_INDEX;
    public bestOctant = STAY;
    public bestHitsSoon = false;
    private hitsSoon = false;
    private strafeSign = 1;
    private desiredX = STILL;
    private desiredY = STILL;

    public steer(view: BotView, start: SteeringStart): void {
        this.collectNearby(view);
        this.desire(view, start);
        const previous = this.bestOctant;
        this.bestOctant = STAY;
        let bestScore = -this.penaltyOf(view, start, STILL, STILL) + (previous === STAY ? KEEP_DIRECTION_BONUS : STILL);
        this.bestHitsSoon = this.hitsSoon;
        for (let octant = 0; octant < OCTANTS; octant++) {
            const dx = OCTANT_X[octant], dy = OCTANT_Y[octant], kept = octant === previous ? KEEP_DIRECTION_BONUS : STILL;
            const score = (dx * this.desiredX + dy * this.desiredY) * DESIRE_WEIGHT - this.penaltyOf(view, start, dx, dy) + kept;
            if (score <= bestScore) continue;
            bestScore = score;
            this.bestOctant = octant;
            this.bestHitsSoon = this.hitsSoon;
        }
    }

    private collectNearby(view: BotView): void {
        const threats = view.threats, nearby = this.nearby;
        nearby.length = 0;
        this.nearestEnemy = NO_INDEX;
        this.nearestBoss = NO_INDEX;
        let nearestSquared = Number.POSITIVE_INFINITY, nearestBossSquared = Number.POSITIVE_INFINITY;
        for (let i = 0; i < threats.count; i++) {
            const dx = threats.x[i] - view.shipX, dy = threats.y[i] - view.shipY, squared = dx * dx + dy * dy;
            const kind = threats.kind[i];
            if (kind === ThreatKind.Enemy && squared < nearestSquared) {
                nearestSquared = squared;
                this.nearestEnemy = i;
            }
            if (kind === ThreatKind.Boss && squared < nearestBossSquared) {
                nearestBossSquared = squared;
                this.nearestBoss = i;
            }
            const reach = AWARENESS_UNITS + threats.radius[i] + threats.fastestSpeedOf(i) * LONGEST_HORIZON_S;
            if (kind === ThreatKind.Boss || squared < reach * reach) nearby.push(i);
        }
    }

    private desire(view: BotView, start: SteeringStart): void {
        const threats = view.threats;
        let x = STILL, y = STILL;
        for (const i of this.nearby) {
            const dx = start.x - threats.x[i], dy = start.y - threats.y[i];
            const distance = Math.max(Number.EPSILON, Math.hypot(dx, dy));
            if (distance > AWARENESS_UNITS + threats.radius[i]) continue;
            const gap = Math.max(AWAY_GAP_FLOOR_UNITS, distance - threats.radius[i] - view.shipRadius);
            const weight = 1 / (gap * gap);
            x += dx / distance * weight;
            y += dy / distance * weight;
        }
        const fromCentre = Math.max(Number.EPSILON, Math.hypot(start.x, start.y));
        x += wallPush(start.x, view.limitX) - start.x * CENTRE_PULL_PER_UNIT - start.y / fromCentre * CIRCLING_WEIGHT;
        y += wallPush(start.y, view.limitY) - start.y * CENTRE_PULL_PER_UNIT + start.x / fromCentre * CIRCLING_WEIGHT;
        if (this.huntsStragglers(view)) {
            const target = this.nearestEnemy, dx = threats.x[target] - start.x, dy = threats.y[target] - start.y, distance = Math.hypot(dx, dy);
            if (distance > HUNT_DISTANCE_UNITS) {
                x += dx / distance * HUNT_WEIGHT;
                y += dy / distance * HUNT_WEIGHT;
            }
        }
        if (this.nearestBoss !== NO_INDEX) {
            const boss = this.nearestBoss;
            const dx = start.x - threats.x[boss], dy = start.y - threats.y[boss];
            const distance = Math.max(Number.EPSILON, Math.hypot(dx, dy));
            const ux = dx / distance, uy = dy / distance;
            const nearWall = Math.abs(start.x) > view.limitX - STRAFE_FLIP_WALL_UNITS || Math.abs(start.y) > view.limitY - STRAFE_FLIP_WALL_UNITS;
            if (nearWall && (-uy * start.x + ux * start.y) * this.strafeSign > 0) this.strafeSign = -this.strafeSign;
            const radial = (BOSS_PREFERRED_DISTANCE_UNITS - distance) / BOSS_PREFERRED_DISTANCE_UNITS;
            x += -uy * this.strafeSign * BOSS_STRAFE_WEIGHT + ux * radial * BOSS_RADIAL_WEIGHT;
            y += ux * this.strafeSign * BOSS_STRAFE_WEIGHT + uy * radial * BOSS_RADIAL_WEIGHT;
        }
        const length = Math.hypot(x, y), scale = length > Number.EPSILON ? Math.min(1, length) / length : STILL;
        this.desiredX = x * scale;
        this.desiredY = y * scale;
    }

    private huntsStragglers(view: BotView): boolean {
        return this.nearestEnemy !== NO_INDEX && this.nearestBoss === NO_INDEX && view.threats.count <= HUNT_MAX_THREATS;
    }

    private penaltyOf(view: BotView, start: SteeringStart, dx: number, dy: number): number {
        const threats = view.threats, speed = view.shipSpeed;
        let penalty = 0;
        this.hitsSoon = false;
        for (let sample = 0; sample < HORIZON_S.length; sample++) {
            const t = HORIZON_S[sample], tMs = t * MS_PER_SECOND + start.leadMs, weight = HORIZON_WEIGHT[sample], shielded = tMs < view.invulnerableMs;
            const sx = clampedTo(start.x + dx * speed * t, view.limitX), sy = clampedTo(start.y + dy * speed * t, view.limitY);
            let hit = false, near = STILL, closest = STILL;
            for (const i of this.nearby) {
                let tx: number, ty: number;
                const seek = threats.seekSpeed[i];
                if (seek > 0) {
                    const ex = sx - threats.x[i], ey = sy - threats.y[i], distance = Math.hypot(ex, ey);
                    const travel = distance > 0 ? Math.min(seek * tMs / MS_PER_SECOND, distance) / distance : STILL;
                    tx = threats.x[i] + ex * travel;
                    ty = threats.y[i] + ey * travel;
                } else {
                    const before = Math.min(tMs, threats.switchMs[i]) / MS_PER_SECOND, after = Math.max(0, tMs - threats.switchMs[i]) / MS_PER_SECOND;
                    tx = threats.x[i] + threats.vx[i] * before + threats.afterVx[i] * after;
                    ty = threats.y[i] + threats.vy[i] * before + threats.afterVy[i] * after;
                }
                const gap = Math.hypot(sx - tx, sy - ty) - threats.radius[i] - view.shipRadius;
                if (gap >= COMFORT_GAP_UNITS) continue;
                if (gap < 0 && !shielded) {
                    hit = true;
                    break;
                }
                const closeness = Math.min(1, (COMFORT_GAP_UNITS - gap) / COMFORT_GAP_UNITS);
                near += closeness * closeness;
                closest = Math.max(closest, closeness);
            }
            if (hit && sample < IMMINENT_SAMPLES) this.hitsSoon = true;
            penalty += (hit ? HIT_PENALTY : (Math.min(near, NEAR_CAP) + closest * closest * CLOSEST_WEIGHT) * NEAR_PENALTY) * weight;
            const wallX = Math.min(view.limitX - Math.abs(sx), WALL_MARGIN_UNITS), wallY = Math.min(view.limitY - Math.abs(sy), WALL_MARGIN_UNITS);
            const wallCloseness = Math.max(1 - wallX / WALL_MARGIN_UNITS, 1 - wallY / WALL_MARGIN_UNITS);
            penalty += WALL_PENALTY * weight * wallCloseness * wallCloseness;
        }
        return penalty;
    }
}
