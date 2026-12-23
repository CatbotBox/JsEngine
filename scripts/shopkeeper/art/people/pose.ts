import type {Point} from "../canvas";

export const Mood = {
    Calm: "calm",
    Blink: "blink",
    Happy: "happy",
    Impatient: "impatient",
    Sad: "sad",
    Angry: "angry",
    Hurried: "hurried",
    Humble: "humble",
    Knowing: "knowing",
    Proud: "proud",
    GlancingBack: "glancingBack",
    GlancingAhead: "glancingAhead",
    Curious: "curious",
} as const;

export type Mood = typeof Mood[keyof typeof Mood];

export const ArmPlace = {
    BehindBody: "behindBody",
    BeforeBody: "beforeBody",
    BeforeHead: "beforeHead",
} as const;

export type ArmPlace = typeof ArmPlace[keyof typeof ArmPlace];

export const Facing = {
    Ahead: "ahead",
    Back: "back",
} as const;

export type Facing = typeof Facing[keyof typeof Facing];

export const Luggage = {
    Held: "held",
    SetDown: "setDown",
} as const;

export type Luggage = typeof Luggage[keyof typeof Luggage];

export const Holding = {
    Nothing: "nothing",
    Purse: "purse",
    Coin: "coin",
} as const;

export type Holding = typeof Holding[keyof typeof Holding];

export interface Pose {
    readonly mood: Mood;
    readonly bobPx: number;
    readonly leanPx: number;
    readonly headDropPx: number;
    readonly headShiftPx: number;
    readonly facing: Facing;
    readonly nearFoot: Point;
    readonly farFoot: Point;
    readonly nearHand: Point;
    readonly farHand: Point;
    readonly nearElbowOrNullForBent: Point | null;
    readonly farElbowOrNullForBent: Point | null;
    readonly nearArm: ArmPlace;
    readonly farArm: ArmPlace;
    readonly luggage: Luggage;
    readonly holding: Holding;
    readonly coinRisePx: number;
    readonly sway: number;
}

export interface PersonClip {
    readonly name: string;
    readonly frameMs: number;
    readonly mirrored: boolean;
    readonly poses: readonly Pose[];
}

const FULL_TURN = Math.PI * 2;
const WALK_FRAMES = 6;
const STRIDE_PX = 5;
const LIFT_PX = 2.4;
const NEAR_REST: Point = [-3, 0];
export const FAR_REST: Point = [3, 0];
const NEAR_HAND_REST: Point = [-7, 10];
const FAR_HAND_REST: Point = [7, 9];
const ARM_SWING_PX = 4;
export const WALK_FRAME_MS = 95;

export const STANDING: Pose = {
    mood: Mood.Calm, bobPx: 0, leanPx: 0, headDropPx: 0, headShiftPx: 0, facing: Facing.Ahead, nearFoot: NEAR_REST, farFoot: FAR_REST, nearHand: NEAR_HAND_REST, farHand: FAR_HAND_REST,
    nearElbowOrNullForBent: null, farElbowOrNullForBent: null, nearArm: ArmPlace.BeforeBody, farArm: ArmPlace.BehindBody, luggage: Luggage.Held, holding: Holding.Nothing, coinRisePx: 0, sway: 0,
};

function footAt(turn: number): Point {
    return [Math.cos(turn) * STRIDE_PX, -Math.max(0, Math.sin(turn)) * LIFT_PX];
}

export function walkPoses(changes: Partial<Pose>): readonly Pose[] {
    return Array.from({length: WALK_FRAMES}, (_, frame) => {
        const turn = frame / WALK_FRAMES * FULL_TURN, swing = Math.cos(turn);
        return {
            ...STANDING,
            nearFoot: footAt(turn), farFoot: footAt(turn + Math.PI),
            nearHand: [NEAR_HAND_REST[0] + 2 - swing * ARM_SWING_PX, NEAR_HAND_REST[1]], farHand: [FAR_HAND_REST[0] - 2 + swing * ARM_SWING_PX, FAR_HAND_REST[1]],
            bobPx: Math.abs(swing) > 0.75 ? 0 : -1, sway: swing, ...changes,
        };
    });
}
