import type {Point} from "../canvas";
import {FAR_REST, Mood, STANDING, WALK_FRAME_MS, walkPoses} from "./pose";
import type {PersonClip, Pose} from "./pose";
import {clip, FACING_COUNTER, FACING_DOOR} from "./clip";
import {WAITING_CLIPS} from "./waitingClips";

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
    ...WAITING_CLIPS,
];
