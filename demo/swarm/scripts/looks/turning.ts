import {FULL_TURN_RAD, HALF} from "@jsengine/engine/math";

export function headingFrameOf(headingRad: number, headings: number): number {
    const nearest = Math.round(headingRad / FULL_TURN_RAD * headings) % headings;
    return nearest < 0 ? nearest + headings : nearest;
}

export function shortestTurnRad(fromRad: number, toRad: number): number {
    const turn = (toRad - fromRad) % FULL_TURN_RAD, halfTurn = FULL_TURN_RAD * HALF;
    if (turn > halfTurn) return turn - FULL_TURN_RAD;
    return turn < -halfTurn ? turn + FULL_TURN_RAD : turn;
}

export function turnedToward(fromRad: number, toRad: number, maxTurnRad: number): number {
    const turn = shortestTurnRad(fromRad, toRad);
    return Math.abs(turn) <= maxTurnRad ? toRad : fromRad + Math.sign(turn) * maxTurnRad;
}
