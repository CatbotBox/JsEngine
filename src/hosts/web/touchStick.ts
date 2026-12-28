export interface StickDeflection {
    x: number;
    y: number;
}

const UNIT_RADIUS = 1;
const CENTERED = 0;

function clampedUnit(value: number): number {
    return value < -UNIT_RADIUS ? -UNIT_RADIUS : value > UNIT_RADIUS ? UNIT_RADIUS : value;
}

export function stickDeflectionInto(offsetX: number, offsetY: number, radius: number, into: StickDeflection): StickDeflection {
    if (!(radius > CENTERED) || !Number.isFinite(offsetX) || !Number.isFinite(offsetY)) {
        into.x = CENTERED;
        into.y = CENTERED;
        return into;
    }
    let x = offsetX / radius, y = offsetY / radius;
    const length = Math.hypot(x, y);
    if (length > UNIT_RADIUS) {
        x /= length;
        y /= length;
    }
    into.x = clampedUnit(x);
    into.y = clampedUnit(y);
    return into;
}

export enum StickLanding {
    CenterMovesToFinger,
    CenterStays,
}

export interface StickCenter {
    centerX: number;
    centerY: number;
}

export function pullCenterAfterFinger(center: StickCenter, fingerX: number, fingerY: number, reach: number): void {
    const offsetX = fingerX - center.centerX, offsetY = fingerY - center.centerY;
    const distance = Math.hypot(offsetX, offsetY);
    if (!(distance > reach)) return;
    const pulledFraction = (distance - reach) / distance;
    center.centerX += offsetX * pulledFraction;
    center.centerY += offsetY * pulledFraction;
}
