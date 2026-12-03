export const ThreatKind = {
    Enemy: 0,
    Shot: 1,
    Boss: 2,
} as const;

export type ThreatKind = typeof ThreatKind[keyof typeof ThreatKind];

export const NEVER_MS = Number.POSITIVE_INFINITY;

const INITIAL_THREAT_CAPACITY = 1024;
const CAPACITY_GROWTH_FACTOR = 2;
const NOT_SEEKING = 0;
const STILL = 0;

function grownTo<T extends Float64Array | Uint8Array>(from: T, size: number, make: (size: number) => T): T {
    const grown = make(size);
    grown.set(from);
    return grown;
}

const float64s = (size: number) => new Float64Array(size);
const bytes = (size: number) => new Uint8Array(size);

export class ThreatField {
    public count = 0;
    public x = float64s(INITIAL_THREAT_CAPACITY);
    public y = float64s(INITIAL_THREAT_CAPACITY);
    public radius = float64s(INITIAL_THREAT_CAPACITY);
    public vx = float64s(INITIAL_THREAT_CAPACITY);
    public vy = float64s(INITIAL_THREAT_CAPACITY);
    public seekSpeed = float64s(INITIAL_THREAT_CAPACITY);
    public switchMs = float64s(INITIAL_THREAT_CAPACITY);
    public afterVx = float64s(INITIAL_THREAT_CAPACITY);
    public afterVy = float64s(INITIAL_THREAT_CAPACITY);
    public kind = bytes(INITIAL_THREAT_CAPACITY);
    public entity = float64s(INITIAL_THREAT_CAPACITY);

    public clear(): void {
        this.count = 0;
    }

    public addSeeker(entity: number, kind: ThreatKind, x: number, y: number, radius: number, seekSpeed: number): void {
        this.add(entity, kind, x, y, radius, seekSpeed, STILL, STILL, NEVER_MS, STILL, STILL);
    }

    public addMover(entity: number, kind: ThreatKind, x: number, y: number, radius: number, vx: number, vy: number, switchMs: number, afterVx: number, afterVy: number): void {
        this.add(entity, kind, x, y, radius, NOT_SEEKING, vx, vy, switchMs, afterVx, afterVy);
    }

    public fastestSpeedOf(i: number): number {
        return Math.max(this.seekSpeed[i], Math.hypot(this.vx[i], this.vy[i]), Math.hypot(this.afterVx[i], this.afterVy[i]));
    }

    private add(entity: number, kind: ThreatKind, x: number, y: number, radius: number, seekSpeed: number, vx: number, vy: number, switchMs: number, afterVx: number, afterVy: number): void {
        if (this.count === this.x.length) this.grow();
        const i = this.count++;
        this.entity[i] = entity;
        this.kind[i] = kind;
        this.x[i] = x;
        this.y[i] = y;
        this.radius[i] = radius;
        this.seekSpeed[i] = seekSpeed;
        this.vx[i] = vx;
        this.vy[i] = vy;
        this.switchMs[i] = switchMs;
        this.afterVx[i] = afterVx;
        this.afterVy[i] = afterVy;
    }

    private grow(): void {
        const size = this.x.length * CAPACITY_GROWTH_FACTOR;
        this.x = grownTo(this.x, size, float64s);
        this.y = grownTo(this.y, size, float64s);
        this.radius = grownTo(this.radius, size, float64s);
        this.vx = grownTo(this.vx, size, float64s);
        this.vy = grownTo(this.vy, size, float64s);
        this.seekSpeed = grownTo(this.seekSpeed, size, float64s);
        this.switchMs = grownTo(this.switchMs, size, float64s);
        this.afterVx = grownTo(this.afterVx, size, float64s);
        this.afterVy = grownTo(this.afterVy, size, float64s);
        this.kind = grownTo(this.kind, size, bytes);
        this.entity = grownTo(this.entity, size, float64s);
    }
}

export interface BotView {
    readonly frameMs: number;
    readonly shipX: number;
    readonly shipY: number;
    readonly shipRadius: number;
    readonly shipSpeed: number;
    readonly bulletSpeed: number;
    readonly invulnerableMs: number;
    readonly bombs: number;
    readonly limitX: number;
    readonly limitY: number;
    readonly threats: ThreatField;
}
