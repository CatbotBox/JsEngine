import type {Random} from "@jsengine/engine/math";

const NONE = 0;
const LAST_OFFSET = 1;

interface AmountRange {
    readonly lowest: number;
    readonly highest: number;
}

interface CountRange {
    readonly fewest: number;
    readonly most: number;
}

export function pickedOf<T>(choices: readonly T[], random: Random): T {
    if (choices.length === NONE) throw new Error("there is nothing to pick from");
    return choices[random.indexBelow(choices.length)];
}

export function pickedByWeight<T>(choices: readonly T[], weightOf: (choice: T) => number, random: Random): T | undefined {
    const weights = choices.map(choice => Math.max(NONE, weightOf(choice)));
    let remaining = random.next() * weights.reduce((total, weight) => total + weight, NONE);
    for (let index = 0; index < choices.length; index++) {
        remaining -= weights[index];
        if (remaining < NONE) return choices[index];
    }
    return choices.findLast((_, index) => weights[index] > NONE);
}

export function amountIn({lowest, highest}: AmountRange, random: Random): number {
    return random.between(lowest, highest);
}

export function countIn({fewest, most}: CountRange, random: Random): number {
    return fewest + random.indexBelow(most - fewest + LAST_OFFSET);
}

export function happens(chance: number, random: Random): boolean {
    return random.next() < chance;
}
