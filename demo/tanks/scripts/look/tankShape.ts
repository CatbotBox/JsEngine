import {directionXOf, directionYOf} from "../directions";

export const TANK_IMAGE_PIXELS = 9;

export const TankPart = {
    None: 0,
    Tread: 1,
    Hull: 2,
    Nose: 3,
    Turret: 4,
    Barrel: 5,
} as const;

export type TankPart = typeof TankPart[keyof typeof TankPart];

const CENTRE_UNITS = TANK_IMAGE_PIXELS / 2;
const SAMPLES_PER_AXIS = 4;
const SAMPLES = SAMPLES_PER_AXIS * SAMPLES_PER_AXIS;
const PART_COUNT = 6;
const HALF_LENGTH_UNITS = 2.5;
const HALF_WIDTH_UNITS = 2.5;
const TREAD_INNER_UNITS = 1.4;
const HULL_HALF_LENGTH_UNITS = 2.2;
const NOSE_START_UNITS = 1.2;
const TURRET_RADIUS_UNITS = 1.45;
const BARREL_START_UNITS = 0.5;
const BARREL_END_UNITS = 4.5;
const BARREL_HALF_WIDTH_UNITS = 0.5;
const BARREL_MIN_SAMPLES = 5;
const TURRET_MIN_SAMPLES = 6;
const EMPTY_MIN_SAMPLES = 9;
const SAMPLE_CENTRE_FRACTION = 0.5;
const NO_SAMPLES = 0;

function partAt(forward: number, side: number): TankPart {
    const across = Math.abs(side);
    if (forward >= BARREL_START_UNITS && forward <= BARREL_END_UNITS && across <= BARREL_HALF_WIDTH_UNITS) return TankPart.Barrel;
    if (forward * forward + side * side <= TURRET_RADIUS_UNITS * TURRET_RADIUS_UNITS) return TankPart.Turret;
    if (Math.abs(forward) > HALF_LENGTH_UNITS || across > HALF_WIDTH_UNITS) return TankPart.None;
    if (across >= TREAD_INNER_UNITS) return TankPart.Tread;
    if (Math.abs(forward) > HULL_HALF_LENGTH_UNITS) return TankPart.None;
    return forward >= NOSE_START_UNITS ? TankPart.Nose : TankPart.Hull;
}

function majorityOf(counts: Int32Array): TankPart {
    if (counts[TankPart.Barrel] >= BARREL_MIN_SAMPLES) return TankPart.Barrel;
    if (counts[TankPart.Turret] >= TURRET_MIN_SAMPLES) return TankPart.Turret;
    if (counts[TankPart.None] >= EMPTY_MIN_SAMPLES) return TankPart.None;
    let best: TankPart = TankPart.Tread;
    for (const part of [TankPart.Hull, TankPart.Nose]) if (counts[part] > counts[best]) best = part;
    return best;
}

export function tankPartsFacing(direction: number): TankPart[] {
    const cos = directionXOf(direction), sin = directionYOf(direction), parts: TankPart[] = [], counts = new Int32Array(PART_COUNT);
    for (let y = 0; y < TANK_IMAGE_PIXELS; y++) {
        for (let x = 0; x < TANK_IMAGE_PIXELS; x++) {
            counts.fill(NO_SAMPLES);
            for (let sample = 0; sample < SAMPLES; sample++) {
                const dx = x + ((sample % SAMPLES_PER_AXIS) + SAMPLE_CENTRE_FRACTION) / SAMPLES_PER_AXIS - CENTRE_UNITS;
                const dy = y + (Math.floor(sample / SAMPLES_PER_AXIS) + SAMPLE_CENTRE_FRACTION) / SAMPLES_PER_AXIS - CENTRE_UNITS;
                counts[partAt(dx * cos + dy * sin, dy * cos - dx * sin)]++;
            }
            parts.push(majorityOf(counts));
        }
    }
    return parts;
}
