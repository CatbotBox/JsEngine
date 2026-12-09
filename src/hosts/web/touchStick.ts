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
