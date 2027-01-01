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
const RADIANS_PER_DEGREE = Math.PI / HALF_TURN_DEGREES;
const NORMAL_SIGN = 1;
const INVERTED_SIGN = -1;
const HELD_ACROSS_PICTURE_DEGREES = 45;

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

function turnedToScreenInto(towardDeviceRight: number, towardDeviceBottom: number, angleDegrees: number, into: StickDeflection): StickDeflection {
    switch (screenQuarterTurns(angleDegrees)) {
        case UPRIGHT:
            into.x = towardDeviceRight;
            into.y = towardDeviceBottom;
            break;
        case TURNED_LEFT:
            into.x = towardDeviceBottom;
            into.y = -towardDeviceRight;
            break;
        case UPSIDE_DOWN:
            into.x = -towardDeviceRight;
            into.y = -towardDeviceBottom;
            break;
        default:
            into.x = -towardDeviceBottom;
            into.y = towardDeviceRight;
            break;
    }
    return into;
}

export function screenTiltInto(betaDegrees: number, gammaDegrees: number, angleDegrees: number, into: StickDeflection): StickDeflection {
    const beta = betaDegrees * RADIANS_PER_DEGREE, gamma = gammaDegrees * RADIANS_PER_DEGREE;
    const gravityIntoBack = Math.cos(beta) * Math.cos(gamma);
    const gravity = turnedToScreenInto(Math.cos(beta) * Math.sin(gamma), Math.sin(beta), angleDegrees, into);
    into.y = withoutNegativeZero(Math.atan2(gravity.y, gravityIntoBack) / RADIANS_PER_DEGREE);
    into.x = withoutNegativeZero(Math.asin(gravity.x) / RADIANS_PER_DEGREE);
    return into;
}

function directionSign(direction: TouchGyroDirection): number {
    return direction === TouchGyroDirection.Inverted ? INVERTED_SIGN : NORMAL_SIGN;
}

export function tiltDeflectionInto(xDegrees: number, yDegrees: number, gyro: TouchControlsGyroLayout, into: StickDeflection): StickDeflection {
    const tilt = Math.hypot(xDegrees, yDegrees);
    if (!(tilt > gyro.deadzoneDegrees)) {
        into.x = CENTERED;
        into.y = CENTERED;
        return into;
    }
    const span = gyro.fullTiltDegrees - gyro.deadzoneDegrees;
    const deflection = span > CENTERED ? Math.min(UNIT_RADIUS, (tilt - gyro.deadzoneDegrees) / span) : UNIT_RADIUS;
    into.x = withoutNegativeZero(xDegrees / tilt * deflection * directionSign(gyro.xDirection));
    into.y = withoutNegativeZero(yDegrees / tilt * deflection * directionSign(gyro.yDirection));
    return into;
}

export class TiltCalibration {
    private calibrated = false;
    private neutralX = CENTERED;
    private neutralY = CENTERED;
    private neutralQuarterTurns = UPRIGHT;

    public reset(): void {
        this.calibrated = false;
    }

    public deflectionInto(reading: TiltReading, angleDegrees: number, gyro: TouchControlsGyroLayout, into: StickDeflection): boolean {
        const beta = reading.beta, gamma = reading.gamma;
        if (beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return false;
        const quarterTurns = screenQuarterTurns(angleDegrees);
        screenTiltInto(beta, gamma, angleDegrees, into);
        if (!this.calibrated || quarterTurns !== this.neutralQuarterTurns) {
            this.calibrated = Math.abs(into.x) <= HELD_ACROSS_PICTURE_DEGREES;
            this.neutralX = into.x;
            this.neutralY = into.y;
            this.neutralQuarterTurns = quarterTurns;
            into.x = CENTERED;
            into.y = CENTERED;
            return true;
        }
        tiltDeflectionInto(wrappedDegrees(into.x - this.neutralX), wrappedDegrees(into.y - this.neutralY), gyro, into);
        return true;
    }
}
