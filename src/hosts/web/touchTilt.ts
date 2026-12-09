import type {TouchControlsGyroLayout} from "../../engine/input/touchControlsCommandDecoding";
import {TouchGyroDirection} from "../../engine/input/touchControlsGyro";
import type {StickDeflection} from "./touchStick";

export interface TiltReading {
    readonly beta: number | null;
    readonly gamma: number | null;
}

const FULL_TURN_DEGREES = 360;
const HALF_TURN_DEGREES = 180;
const QUARTER_TURN_DEGREES = 90;
const QUARTER_TURNS_PER_TURN = 4;
const UPRIGHT = 0;
const TURNED_LEFT = 1;
const UPSIDE_DOWN = 2;
const CENTERED = 0;
const UNIT_RADIUS = 1;
const NORMAL_SIGN = 1;
const INVERTED_SIGN = -1;

function withoutNegativeZero(value: number): number {
    return value === CENTERED ? CENTERED : value;
}

export function wrappedDegrees(degrees: number): number {
    return ((degrees + HALF_TURN_DEGREES) % FULL_TURN_DEGREES + FULL_TURN_DEGREES) % FULL_TURN_DEGREES - HALF_TURN_DEGREES;
}

export function screenQuarterTurns(angleDegrees: number): number {
    if (!Number.isFinite(angleDegrees)) return UPRIGHT;
    const turns = Math.round(angleDegrees / QUARTER_TURN_DEGREES) % QUARTER_TURNS_PER_TURN;
    return turns < UPRIGHT ? turns + QUARTER_TURNS_PER_TURN : turns;
}

export function screenTiltInto(betaDegrees: number, gammaDegrees: number, angleDegrees: number, into: StickDeflection): StickDeflection {
    switch (screenQuarterTurns(angleDegrees)) {
        case UPRIGHT:
            into.x = gammaDegrees;
            into.y = betaDegrees;
            break;
        case TURNED_LEFT:
            into.x = betaDegrees;
            into.y = -gammaDegrees;
            break;
        case UPSIDE_DOWN:
            into.x = -gammaDegrees;
            into.y = -betaDegrees;
            break;
        default:
            into.x = -betaDegrees;
            into.y = gammaDegrees;
            break;
    }
    into.x = withoutNegativeZero(into.x);
    into.y = withoutNegativeZero(into.y);
    return into;
}

function directionSign(direction: TouchGyroDirection): number {
    return direction === TouchGyroDirection.Inverted ? INVERTED_SIGN : NORMAL_SIGN;
}

export function tiltDeflectionInto(betaDegrees: number, gammaDegrees: number, angleDegrees: number, gyro: TouchControlsGyroLayout, into: StickDeflection): StickDeflection {
    screenTiltInto(betaDegrees, gammaDegrees, angleDegrees, into);
    const tilt = Math.hypot(into.x, into.y);
    if (!(tilt > gyro.deadzoneDegrees)) {
        into.x = CENTERED;
        into.y = CENTERED;
        return into;
    }
    const span = gyro.fullTiltDegrees - gyro.deadzoneDegrees;
    const deflection = span > CENTERED ? Math.min(UNIT_RADIUS, (tilt - gyro.deadzoneDegrees) / span) : UNIT_RADIUS;
    into.x = withoutNegativeZero(into.x / tilt * deflection * directionSign(gyro.xDirection));
    into.y = withoutNegativeZero(into.y / tilt * deflection * directionSign(gyro.yDirection));
    return into;
}

export class TiltCalibration {
    private calibrated = false;
    private neutralBeta = CENTERED;
    private neutralGamma = CENTERED;
    private neutralQuarterTurns = UPRIGHT;

    public reset(): void {
        this.calibrated = false;
    }

    public deflectionInto(reading: TiltReading, angleDegrees: number, gyro: TouchControlsGyroLayout, into: StickDeflection): boolean {
        const beta = reading.beta, gamma = reading.gamma;
        if (beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return false;
        const quarterTurns = screenQuarterTurns(angleDegrees);
        if (!this.calibrated || quarterTurns !== this.neutralQuarterTurns) {
            this.calibrated = true;
            this.neutralBeta = beta;
            this.neutralGamma = gamma;
            this.neutralQuarterTurns = quarterTurns;
            into.x = CENTERED;
            into.y = CENTERED;
            return true;
        }
        tiltDeflectionInto(wrappedDegrees(beta - this.neutralBeta), wrappedDegrees(gamma - this.neutralGamma), angleDegrees, gyro, into);
        return true;
    }
}
