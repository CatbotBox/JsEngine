import {BotRandom} from "./botRandom";
import type {BotSkill} from "./botRandom";
import {MS_PER_SECOND} from "../../../src/engine/math/units";
import {clampedTo, OCTANT_X, OCTANT_Y, Steering, STAY} from "./steering";
import type {BotView} from "./threatField";

export interface BotDecision {
    moveOctant: number;
    aimX: number;
    aimY: number;
    fire: boolean;
    bomb: boolean;
}

const NO_INDEX = -1;
const CLOSE_TARGET_UNITS = 14;
const DANGER_RADIUS_UNITS = 9;
const DANGER_THREATS_TO_BOMB = 7;
const BOMB_COOLDOWN_MS = 1200;
const INVULNERABLE_BOMB_GRACE_MS = 250;
const AIM_ERROR_CORRELATION_MS = 220;
const RAD_PER_DEGREE = Math.PI / 180;
const ORIGIN = 0;
const STILL = 0;
const LEAD_PASSES = 2;

function idleDecision(): BotDecision {
    return {moveOctant: STAY, aimX: ORIGIN, aimY: ORIGIN, fire: false, bomb: false};
}

export class SwarmBot {
    private readonly delayed: BotDecision[] = [];
    private readonly steering = new Steering();
    private aimErrorRad = 0;
    private bombCooldownMs = 0;
    private targetEntity = NO_INDEX;
    private targetX = ORIGIN;
    private targetY = ORIGIN;

    public constructor(private readonly skill: BotSkill, private readonly random: BotRandom, frameMs: number) {
        const reactionFrames = Math.max(0, Math.round(skill.reactionMs / frameMs));
        for (let i = 0; i <= reactionFrames; i++) this.delayed.push(idleDecision());
    }

    public decide(view: BotView): BotDecision {
        const fresh = this.delayed.shift()!;
        this.plan(view, fresh);
        this.delayed.push(fresh);
        return this.delayed[0];
    }

    private plan(view: BotView, decision: BotDecision): void {
        this.bombCooldownMs = Math.max(0, this.bombCooldownMs - view.frameMs);
        const steering = this.steering, frameSeconds = view.frameMs / MS_PER_SECOND;
        let x = view.shipX, y = view.shipY;
        for (const queued of this.delayed) {
            if (queued.moveOctant === STAY) continue;
            x = clampedTo(x + OCTANT_X[queued.moveOctant] * view.shipSpeed * frameSeconds, view.limitX);
            y = clampedTo(y + OCTANT_Y[queued.moveOctant] * view.shipSpeed * frameSeconds, view.limitY);
        }
        steering.steer(view, {x, y, leadMs: this.delayed.length * view.frameMs});
        decision.moveOctant = steering.bestOctant;
        this.aim(view, decision);
        decision.bomb = this.wantsBomb(view, steering.bestHitsSoon);
        if (decision.bomb) this.bombCooldownMs = BOMB_COOLDOWN_MS;
    }

    private aim(view: BotView, decision: BotDecision): void {
        const threats = view.threats, steering = this.steering;
        let target = steering.nearestEnemy;
        if (steering.nearestBoss !== NO_INDEX) {
            const nearestDistance = target === NO_INDEX ? Number.POSITIVE_INFINITY : Math.hypot(threats.x[target] - view.shipX, threats.y[target] - view.shipY);
            if (nearestDistance > CLOSE_TARGET_UNITS) target = steering.nearestBoss;
        }
        const correlation = Math.exp(-view.frameMs / AIM_ERROR_CORRELATION_MS);
        const kick = Math.sqrt(1 - correlation * correlation) * this.skill.aimErrorDegrees * RAD_PER_DEGREE * this.random.gaussian();
        this.aimErrorRad = this.aimErrorRad * correlation + kick;
        if (target === NO_INDEX) {
            decision.fire = false;
            return;
        }
        const targetX = threats.x[target], targetY = threats.y[target], entity = threats.entity[target];
        const tracked = entity === this.targetEntity;
        const vx = tracked ? (targetX - this.targetX) / (view.frameMs / MS_PER_SECOND) : STILL, vy = tracked ? (targetY - this.targetY) / (view.frameMs / MS_PER_SECOND) : STILL;
        this.targetEntity = entity;
        this.targetX = targetX;
        this.targetY = targetY;
        let leadSeconds = Math.hypot(targetX - view.shipX, targetY - view.shipY) / view.bulletSpeed;
        for (let pass = 0; pass < LEAD_PASSES; pass++) leadSeconds = Math.hypot(targetX + vx * leadSeconds - view.shipX, targetY + vy * leadSeconds - view.shipY) / view.bulletSpeed;
        const dx = targetX + vx * leadSeconds - view.shipX, dy = targetY + vy * leadSeconds - view.shipY;
        const distance = Math.hypot(dx, dy), angle = Math.atan2(dy, dx) + this.aimErrorRad;
        decision.aimX = view.shipX + Math.cos(angle) * distance;
        decision.aimY = view.shipY + Math.sin(angle) * distance;
        decision.fire = true;
    }

    private dangerCount(view: BotView): number {
        const threats = view.threats;
        let count = 0;
        for (const i of this.steering.nearby) {
            const gap = Math.hypot(threats.x[i] - view.shipX, threats.y[i] - view.shipY) - threats.radius[i] - view.shipRadius;
            if (gap < DANGER_RADIUS_UNITS) count++;
        }
        return count;
    }

    private wantsBomb(view: BotView, hitsSoon: boolean): boolean {
        if (view.bombs <= 0 || this.bombCooldownMs > 0 || view.invulnerableMs > INVULNERABLE_BOMB_GRACE_MS) return false;
        return hitsSoon || this.dangerCount(view) >= DANGER_THREATS_TO_BOMB;
    }
}
