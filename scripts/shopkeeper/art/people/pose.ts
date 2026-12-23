import type {Point} from "../canvas";

export const Mood = {
    Calm: "calm",
    Blink: "blink",
    Happy: "happy",
    Impatient: "impatient",
    Sad: "sad",
    Angry: "angry",
} as const;

export type Mood = typeof Mood[keyof typeof Mood];

export interface Pose {
    readonly mood: Mood;
    readonly bobPx: number;
    readonly leanPx: number;
    readonly headDropPx: number;
    readonly nearFoot: Point;
    readonly farFoot: Point;
    readonly nearHand: Point;
    readonly farHand: Point;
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
const FAR_REST: Point = [3, 0];
const NEAR_HAND_REST: Point = [-7, 10];
const FAR_HAND_REST: Point = [7, 9];
const ARM_SWING_PX = 4;
const WALK_FRAME_MS = 95;

export const STANDING: Pose = {
    mood: Mood.Calm, bobPx: 0, leanPx: 0, headDropPx: 0, nearFoot: NEAR_REST, farFoot: FAR_REST, nearHand: NEAR_HAND_REST, farHand: FAR_HAND_REST, sway: 0,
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

function clip(name: string, frameMs: number, mirrored: boolean, poses: readonly Pose[]): PersonClip {
    return {name, frameMs, mirrored, poses};
}

const FACING_COUNTER = false;
const FACING_DOOR = true;
const BREATH: Pose = {...STANDING, bobPx: 1};
const CROSSED_NEAR: Point = [3, 5];
const CROSSED_FAR: Point = [-2, 6];
const RAISED_FIST: Point = [9, -5];
const HIP_HAND: Point = [-4, 7];
const FOOT_UP: Point = [4, -1.6];

export const CUSTOMER_CLIPS: readonly PersonClip[] = [
    clip("walk", WALK_FRAME_MS, FACING_COUNTER, walkPoses({})),
    clip("idle", 420, FACING_COUNTER, [STANDING, STANDING, BREATH, BREATH, STANDING, {...STANDING, mood: Mood.Blink}]),
    clip("impatient", 170, FACING_COUNTER, [FAR_REST, FOOT_UP].map(farFoot => ({...STANDING, mood: Mood.Impatient, nearHand: CROSSED_NEAR, farHand: CROSSED_FAR, farFoot}))),
    clip("angry", 90, FACING_COUNTER, [0, -2].map(shake => ({...STANDING, mood: Mood.Angry, nearHand: HIP_HAND, farHand: [RAISED_FIST[0], RAISED_FIST[1] + shake], leanPx: 1}))),
    clip("leaveHappy", WALK_FRAME_MS, FACING_DOOR, walkPoses({mood: Mood.Happy, farHand: [7, 3]}).map(pose => ({...pose, bobPx: pose.bobPx * 2}))),
    clip("leaveSad", WALK_FRAME_MS, FACING_DOOR, walkPoses({mood: Mood.Sad, headDropPx: 2})),
    clip("leaveAngry", WALK_FRAME_MS, FACING_DOOR, walkPoses({mood: Mood.Angry, leanPx: 2, nearHand: [-5, 8], farHand: [6, 6]})),
];
