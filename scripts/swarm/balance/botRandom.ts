const MULBERRY_INCREMENT = 0x6d2b79f5;
const UINT32_RANGE = 4294967296;
const SHIFT_A = 15;
const SHIFT_B = 7;
const SHIFT_C = 14;
const ODD_BIT = 1;
const MIX_CONSTANT = 61;
const FULL_TURN_RAD = 2 * Math.PI;
const BOX_MULLER_SCALE = -2;

export class BotRandom {
    private state: number;

    public constructor(seed: number) {
        this.state = seed >>> 0;
    }

    public next(): number {
        this.state = (this.state + MULBERRY_INCREMENT) >>> 0;
        let t = this.state;
        t = Math.imul(t ^ (t >>> SHIFT_A), t | ODD_BIT);
        t ^= t + Math.imul(t ^ (t >>> SHIFT_B), t | MIX_CONSTANT);
        return ((t ^ (t >>> SHIFT_C)) >>> 0) / UINT32_RANGE;
    }

    public indexBelow(count: number): number {
        return Math.floor(this.next() * count);
    }

    public gaussian(): number {
        const u = Math.max(Number.MIN_VALUE, this.next()), v = this.next();
        return Math.sqrt(BOX_MULLER_SCALE * Math.log(u)) * Math.cos(FULL_TURN_RAD * v);
    }
}

export interface BotSkill {
    readonly reactionMs: number;
    readonly aimErrorDegrees: number;
}

export const SKILL_LEVELS: Readonly<Record<string, number>> = {low: 0.25, mid: 0.5, high: 0.8};

const SLOWEST_REACTION_MS = 400;
const FASTEST_REACTION_MS = 100;
const WIDEST_AIM_ERROR_DEGREES = 10;
const NARROWEST_AIM_ERROR_DEGREES = 1;
const LOWEST_LEVEL = 0;
const HIGHEST_LEVEL = 1;

export function skillAt(level: number): BotSkill {
    const clamped = Math.min(HIGHEST_LEVEL, Math.max(LOWEST_LEVEL, level));
    return {
        reactionMs: SLOWEST_REACTION_MS + (FASTEST_REACTION_MS - SLOWEST_REACTION_MS) * clamped,
        aimErrorDegrees: WIDEST_AIM_ERROR_DEGREES + (NARROWEST_AIM_ERROR_DEGREES - WIDEST_AIM_ERROR_DEGREES) * clamped,
    };
}
