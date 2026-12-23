import type {Point} from "../canvas";
import {clip, FACING_COUNTER} from "./clip";
import {ArmPlace, Facing, Holding, Luggage, Mood, STANDING} from "./pose";
import type {PersonClip, Pose} from "./pose";

const WAITING: Pose = {...STANDING, luggage: Luggage.SetDown};

const KNEE_UP_NEAR: Point = [-4, -5];
const KNEE_UP_FAR: Point = [4, -5];
const HURRY: Pose = {...WAITING, mood: Mood.Hurried, nearHand: [-14, 7], nearElbowOrNullForBent: [-10, 5], farHand: [13, -1], farElbowOrNullForBent: [11, 6]};
const HURRY_LEFT: Pose = {...HURRY, leanPx: -1, farFoot: KNEE_UP_FAR};
const HURRY_RIGHT: Pose = {...HURRY, leanPx: 1, nearFoot: KNEE_UP_NEAR, nearHand: [1, 2], nearElbowOrNullForBent: [-9, 6], farHand: [12, 8], farElbowOrNullForBent: [10, 4]};
const LOOK_AT_DOOR: Pose = {...HURRY, facing: Facing.Back};

const BOWED: Pose = {
    ...WAITING, mood: Mood.Humble, bobPx: 2, headDropPx: 2, headShiftPx: 2, nearFoot: [-2, 0], farFoot: [2, 0], holding: Holding.Purse, farArm: ArmPlace.BeforeBody,
    nearHand: [2, 7], farHand: [5, 6], nearElbowOrNullForBent: [-6, 7], farElbowOrNullForBent: [7, 6],
};

const FOLDED: Pose = {
    ...WAITING, mood: Mood.Knowing, headDropPx: -1, headShiftPx: -1, farArm: ArmPlace.BeforeBody, nearFoot: [4, 0], farFoot: [-1, 0],
    nearHand: [5, 4], farHand: [-4, 5], nearElbowOrNullForBent: [-9, 6], farElbowOrNullForBent: [9, 6],
};

const SHOWING_OFF: Pose = {
    ...WAITING, mood: Mood.Proud, headDropPx: -1, holding: Holding.Coin, nearFoot: [-5, 0], farFoot: [5, 0],
    nearHand: [-5, 9], nearElbowOrNullForBent: [-13, 5], farHand: [13, 1], farElbowOrNullForBent: [10, 6],
};

const HIDING_PURSE: Pose = {
    ...WAITING, bobPx: 1, headDropPx: 1, holding: Holding.Purse, nearArm: ArmPlace.BehindBody, nearFoot: [-5, 0], farFoot: [4, 0], farHand: [2, 4], farElbowOrNullForBent: [5, 3],
};
const EDGING_CLOSER: Pose = {...HIDING_PURSE, mood: Mood.GlancingAhead, leanPx: 5, headShiftPx: 3, nearHand: [-11, 7], nearElbowOrNullForBent: [-8, 3]};
const EDGING_AWAY: Pose = {...HIDING_PURSE, mood: Mood.GlancingBack, leanPx: -1, headShiftPx: -2, nearHand: [-15, 7], nearElbowOrNullForBent: [-12, 3]};

const PONDERING: Pose = {...WAITING, mood: Mood.Curious, farArm: ArmPlace.BeforeHead, farHand: [6, -1], farElbowOrNullForBent: [9, 6]};
const LOOKING_BACK: Pose = {...PONDERING, facing: Facing.Back};

export const WAITING_CLIPS: readonly PersonClip[] = [
    clip("restless", 150, FACING_COUNTER, [HURRY_LEFT, HURRY_RIGHT, HURRY_LEFT, HURRY_RIGHT, LOOK_AT_DOOR, LOOK_AT_DOOR]),
    clip("humble", 700, FACING_COUNTER, [BOWED, BOWED, {...BOWED, headDropPx: 3}]),
    clip("knowing", 480, FACING_COUNTER, [FOLDED, FOLDED, FOLDED, FOLDED, FOLDED, {...FOLDED, headDropPx: 1}]),
    clip("proud", 130, FACING_COUNTER, [0, 5, 9, 11, 9, 5, 0, 0].map(coinRisePx => ({...SHOWING_OFF, coinRisePx}))),
    clip("shifty", 420, FACING_COUNTER, [EDGING_CLOSER, EDGING_CLOSER, EDGING_AWAY]),
    clip("browsing", 560, FACING_COUNTER, [PONDERING, PONDERING, {...PONDERING, headDropPx: -2}, LOOKING_BACK, LOOKING_BACK, {...LOOKING_BACK, headDropPx: -2}]),
];
