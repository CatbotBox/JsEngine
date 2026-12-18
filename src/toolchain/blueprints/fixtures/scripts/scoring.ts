import type {Entity, World} from "@jsengine/engine/core";

const UNSCALED = 1;
const STREAK_BONUS = 2;
const NO_STREAK = 0;

export function scaledPoints(points: number, factor?: number): number {
    return points * (factor ?? UNSCALED);
}

export const awardBonus = (world: World, target: Entity, streak?: number, doubled?: boolean): number => {
    const bonus = (streak ?? NO_STREAK) * STREAK_BONUS;
    return doubled === true ? bonus * STREAK_BONUS : bonus;
};

export function announce(message: string): void {
    console.log(message);
}
