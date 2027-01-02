import {MS_PER_SECOND} from "../math/units";

export const PressTiming = {
    TooEarly: "TooEarly",
    Good: "Good",
    Perfect: "Perfect",
    TooLate: "TooLate",
} as const;

export type PressTiming = typeof PressTiming[keyof typeof PressTiming];

export interface PressWindow {
    readonly opensTick: number;
    readonly bestTick: number;
    readonly closesTick: number;
    readonly perfectWithinTicks: number;
}

export function ticksOf(milliseconds: number, ticksPerSecond: number): number {
    return Math.round(milliseconds * ticksPerSecond / MS_PER_SECOND);
}

export function pressTimingAt(tick: number, {opensTick, bestTick, closesTick, perfectWithinTicks}: PressWindow): PressTiming {
    if (tick < opensTick) return PressTiming.TooEarly;
    if (tick > closesTick) return PressTiming.TooLate;
    return Math.abs(tick - bestTick) <= perfectWithinTicks ? PressTiming.Perfect : PressTiming.Good;
}
