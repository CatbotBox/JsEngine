import {TankShapeKind} from "../../generated/config";
import {directionXOf, directionYOf} from "../directions";

export const TankPart = {
    None: 0,
    Tread: 1,
    Hull: 2,
    Nose: 3,
    Turret: 4,
    Barrel: 5,
} as const;

export type TankPart = typeof TankPart[keyof typeof TankPart];

export interface TankShape {
    readonly imagePixels: number;
    readonly halfLengthUnits: number;
    readonly halfWidthUnits: number;
    readonly treadInnerUnits: number;
    readonly hullHalfLengthUnits: number;
    readonly noseStartUnits: number;
    readonly turretRadiusUnits: number;
    readonly barrelStartUnits: number;
    readonly barrelEndUnits: number;
    readonly barrelHalfWidthUnits: number;
}

const STANDARD_TANK_SHAPE: TankShape = {
    imagePixels: 9,
    halfLengthUnits: 2.5,
    halfWidthUnits: 2.5,
    treadInnerUnits: 1.4,
    hullHalfLengthUnits: 2.2,
    noseStartUnits: 1.2,
    turretRadiusUnits: 1.45,
    barrelStartUnits: 0.5,
    barrelEndUnits: 4.5,
    barrelHalfWidthUnits: 0.5,
};

const HEAVY_TANK_SHAPE: TankShape = {
    imagePixels: 11,
    halfLengthUnits: 3,
    halfWidthUnits: 3,
    treadInnerUnits: 1.9,
    hullHalfLengthUnits: 2.7,
    noseStartUnits: 1.6,
    turretRadiusUnits: 1.9,
    barrelStartUnits: 0.6,
    barrelEndUnits: 5.5,
    barrelHalfWidthUnits: 0.75,
};

const SHAPES: Readonly<Record<TankShapeKind, TankShape>> = {
    [TankShapeKind.Standard]: STANDARD_TANK_SHAPE,
    [TankShapeKind.Heavy]: HEAVY_TANK_SHAPE,
};

const SAMPLES_PER_AXIS = 4;
const SAMPLES = SAMPLES_PER_AXIS * SAMPLES_PER_AXIS;
const PART_COUNT = 6;
const BARREL_MIN_SAMPLES = 5;
const TURRET_MIN_SAMPLES = 6;
const EMPTY_MIN_SAMPLES = 9;
const SAMPLE_CENTRE_FRACTION = 0.5;
const NO_SAMPLES = 0;
const HALVES = 2;

export function tankShapeOf(kind: TankShapeKind): TankShape {
    return SHAPES[kind];
}

function partAt(shape: TankShape, forward: number, side: number): TankPart {
    const across = Math.abs(side), turretRadius = shape.turretRadiusUnits;
    if (forward >= shape.barrelStartUnits && forward <= shape.barrelEndUnits && across <= shape.barrelHalfWidthUnits) return TankPart.Barrel;
    if (forward * forward + side * side <= turretRadius * turretRadius) return TankPart.Turret;
    if (Math.abs(forward) > shape.halfLengthUnits || across > shape.halfWidthUnits) return TankPart.None;
    if (across >= shape.treadInnerUnits) return TankPart.Tread;
    if (Math.abs(forward) > shape.hullHalfLengthUnits) return TankPart.None;
    return forward >= shape.noseStartUnits ? TankPart.Nose : TankPart.Hull;
}

function majorityOf(counts: Int32Array): TankPart {
    if (counts[TankPart.Barrel] >= BARREL_MIN_SAMPLES) return TankPart.Barrel;
    if (counts[TankPart.Turret] >= TURRET_MIN_SAMPLES) return TankPart.Turret;
    if (counts[TankPart.None] >= EMPTY_MIN_SAMPLES) return TankPart.None;
    let best: TankPart = TankPart.Tread;
    for (const part of [TankPart.Hull, TankPart.Nose]) if (counts[part] > counts[best]) best = part;
    return best;
}

export function tankPartsFacing(shape: TankShape, direction: number): TankPart[] {
    const cos = directionXOf(direction), sin = directionYOf(direction), parts: TankPart[] = [], counts = new Int32Array(PART_COUNT);
    const pixels = shape.imagePixels, centreUnits = pixels / HALVES;
    for (let y = 0; y < pixels; y++) {
        for (let x = 0; x < pixels; x++) {
            counts.fill(NO_SAMPLES);
            for (let sample = 0; sample < SAMPLES; sample++) {
                const dx = x + ((sample % SAMPLES_PER_AXIS) + SAMPLE_CENTRE_FRACTION) / SAMPLES_PER_AXIS - centreUnits;
                const dy = y + (Math.floor(sample / SAMPLES_PER_AXIS) + SAMPLE_CENTRE_FRACTION) / SAMPLES_PER_AXIS - centreUnits;
                counts[partAt(shape, dx * cos + dy * sin, dy * cos - dx * sin)]++;
            }
            parts.push(majorityOf(counts));
        }
    }
    return parts;
}
