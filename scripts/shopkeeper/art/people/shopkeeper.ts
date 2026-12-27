import type {Point} from "../canvas";
import {flat, shaded} from "../ink";
import {CENTRE_X, drawArms, headPlace} from "./body";
import type {ArmLook} from "./body";
import type {PersonArt} from "./customers";
import {drawHead} from "./face";
import {ArmPlace, Mood, STANDING} from "./pose";
import type {PersonClip, Pose} from "./pose";

const SKIN = shaded("#fcdcb8", "#f0c09a", "#c88c6c");
const SHIRT = shaded("#fcf6e6", "#e8dcc4", "#b8a48c");
const APRON = shaded("#5ca468", "#3f7a4a", "#285434");
const BEARD = shaded("#ffffff", "#dcdce0", "#a4a4b0");
const BOW_TIE = flat("#b03c2e");
const GLASSES = flat("#c8963c");
const SMALL_MOUTH = ["mmm"];
const GAPING_MOUTH = ["mmm", "mmm", " m "];
const HEAD_TOP = 5;
const ARMS: ArmLook = {sleeve: SHIRT, hand: SKIN, shoulderY: 20};

export const SHOPKEEPER: PersonArt = {
    name: "shopkeeper",
    draw(canvas, pose) {
        const [left, top] = headPlace(pose, HEAD_TOP), lean = CENTRE_X + pose.leanPx, bob = pose.bobPx;
        canvas.layer(layer => layer.polygon([[lean - 8, 18 + bob], [lean + 8, 18 + bob], [lean + 9, 34], [lean - 9, 34]], SHIRT));
        canvas.layer(layer => layer.polygon([[lean - 5, 20 + bob], [lean + 5, 20 + bob], [lean + 7, 34], [lean - 7, 34]], APRON));
        drawArms(canvas, pose, ArmPlace.BehindBody, ARMS);
        drawArms(canvas, pose, ArmPlace.BeforeBody, ARMS);
        drawHead(canvas, left, top, pose.mood, {skin: SKIN, brow: BEARD, cheek: flat("#ec9c84")});
        canvas.detail(layer => layer.stamp(["  g  gggg  g", "ggg  g g   g", "  g  g g  g ", "   gg   gg  "], left + 2, top + 4, {g: GLASSES}));
        canvas.layer(layer => layer.stamp(["bbb", "bbbb", "bbbb", "bbb", "bbb"], left - 1, top + 3, {b: BEARD}));
        canvas.layer(layer => layer.stamp([
            "bb          b",
            "bbb bbbbbbb b",
            "bbbbbb   bbbb",
            "bbbbbbbbbbbbb",
            " bbbbbbbbbbb ",
            "  bbbbbbbbb  ",
            "    bbbbb    ",
        ], left, top + 8, {b: BEARD}));
        const mouth = pose.mood === Mood.Sad ? GAPING_MOUTH : SMALL_MOUTH;
        canvas.detail(layer => layer.stamp(mouth, left + 6, top + 10, {m: flat("#7a2c30")}).put(left + 3, top + 1, flat("#fff0d8")).put(left + 4, top + 1, flat("#fff0d8")));
        canvas.detail(layer => layer.stamp(["r  r", "rrrr", "r  r"], left + 5, top + 15, {r: BOW_TIE}));
    },
};

const COUNTER_NEAR: Point = [-8, 7];
const COUNTER_FAR: Point = [8, 7];
const RESTING: Pose = {...STANDING, nearHand: COUNTER_NEAR, farHand: COUNTER_FAR};
const THUMB_UP: Point = [11, -2];
const RAISED_NEAR: Point = [-11, -8];
const RAISED_FAR: Point = [11, -8];
const NEAR_CHEEK: Point = [-8, -5];
const FAR_CHEEK: Point = [8, -5];
const CHIN: Point = [4, 0];
const NOT_MIRRORED = false;

function clip(name: string, frameMs: number, poses: readonly Pose[]): PersonClip {
    return {name, frameMs, mirrored: NOT_MIRRORED, poses};
}

export const SHOPKEEPER_CLIPS: readonly PersonClip[] = [
    clip("idle", 520, [RESTING, RESTING, {...RESTING, bobPx: 1}, {...RESTING, bobPx: 1}, RESTING, {...RESTING, mood: Mood.Blink}]),
    clip("think", 480, [{...RESTING, farHand: CHIN, mood: Mood.Impatient}, {...RESTING, farHand: CHIN, mood: Mood.Impatient, bobPx: 1}]),
    clip("sale", 200, [{...RESTING, mood: Mood.Happy, farHand: THUMB_UP}, {...RESTING, mood: Mood.Happy, farHand: THUMB_UP, bobPx: -1}]),
    clip("greatSale", 160, [{...RESTING, mood: Mood.Happy, nearHand: RAISED_NEAR, farHand: RAISED_FAR, bobPx: -2}, {...RESTING, mood: Mood.Happy, nearHand: RAISED_NEAR, farHand: RAISED_FAR, bobPx: 0}]),
    clip("shocked", 260, [{...RESTING, mood: Mood.Sad, nearHand: NEAR_CHEEK, farHand: FAR_CHEEK, bobPx: 1}, {...RESTING, mood: Mood.Sad, nearHand: NEAR_CHEEK, farHand: FAR_CHEEK, bobPx: 1, headDropPx: 1}]),
];
