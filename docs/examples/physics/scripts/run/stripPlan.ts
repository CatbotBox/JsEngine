import {HALF} from "@jsengine/engine/math";
import type {ViewEdges} from "./marbleRun";
import {boardBetween, BOARD_THICKNESS, LIFT_WIDTH, MARBLE_RADIUS, OWN_NUMBERS, RunFeature, standingBoard} from "./runPlan";
import type {Board, BoardLook, Lift, Loose, Rail, RunPlan, SectionPlace} from "./runPlan";

const RADIANS_PER_DEGREE = Math.PI / 180;
const SLOPE = Math.tan(5 * RADIANS_PER_DEGREE);
const HEADROOM = 1.3;
const FLOOR_ROOM = 0.7;
const FALL = 0.7;
const FIRST_PART = 0.5;
const BOUNCE_PART = 0.35;
const LIFT_PART = 0.4;
const LIFT_GAP = 0.1;
const LIFT_STEP = 0.15;
const LIFT_ANGLE = -4 * RADIANS_PER_DEGREE;
const START_INSET = 0.6;
const START_HEIGHT = 0.1;
const CUP_HEIGHT = 0.9;
const PEG_INSET = 0.1;
const CRATE = 0.45;
const BALL = 0.24;
const CAPSULE_INSET = 1.8;
const PLATE_UNITS = 1.6;
const PLATE_RAISED = 0.04;
const MIDDLE_OF_END = 0.6;

export function stripRunOf(section: SectionPlace | undefined, {top, bottom}: ViewEdges): RunPlan {
    const boards: Board[] = [], loose: Loose[] = [], lifts: Lift[] = [], rails: Rail[] = [];
    if (section === undefined) return {boards, loose, lifts, rails};
    const {name, feature, textLeft: left, textRight: right} = section, width = right - left, isSlippery = feature === RunFeature.Friction;
    const addRail = (from: number, high: number, to: number, look: BoardLook, takesNumbers: boolean): number => {
        const low = high - (to - from) * SLOPE;
        boards.push(boardBetween({x: from, y: high}, {x: to, y: low}, look, name, takesNumbers));
        rails.push({section: name, start: {x: from + START_INSET, y: high + MARBLE_RADIUS + START_HEIGHT}, end: {x: to, y: low}, peg: {x: to - PEG_INSET, y: low + PEG_INSET}});
        return low;
    };
    const look: BoardLook = isSlippery ? "special" : "rail";
    let from: number, high: number;
    if (feature === RunFeature.Lift) {
        const end = left + width * LIFT_PART, low = addRail(left, bottom + FLOOR_ROOM + (end - left) * SLOPE, end, look, isSlippery), shaft = end + LIFT_GAP + LIFT_WIDTH + LIFT_GAP;
        const highest = top - HEADROOM;
        lifts.push({x: (end + shaft) * HALF, y: low - LIFT_STEP - BOARD_THICKNESS, highest, angle: LIFT_ANGLE, section: name});
        boards.push(standingBoard(shaft, bottom, highest - LIFT_STEP, name));
        from = shaft;
        high = highest - LIFT_STEP;
    } else {
        const isBouncy = feature === RunFeature.Bounce, end = left + width * (isBouncy ? BOUNCE_PART : FIRST_PART), low = addRail(left, top - HEADROOM, end, look, isSlippery);
        from = end - FALL * HALF;
        high = isBouncy ? bottom + FLOOR_ROOM + (right - from) * SLOPE : low - FALL;
    }
    const isTaker = isSlippery || feature === RunFeature.Bounce, low = addRail(from, high, right, isTaker ? "special" : "rail", isTaker), middle = from + (right - from) * MIDDLE_OF_END;
    const at = (x: number): number => high - (x - from) * SLOPE;
    boards.push(standingBoard(right, low, low + CUP_HEIGHT, name));
    if (feature === RunFeature.Plate) boards.push(boardBetween({x: middle - PLATE_UNITS * HALF, y: at(middle - PLATE_UNITS * HALF) + PLATE_RAISED}, {x: middle + PLATE_UNITS * HALF, y: at(middle + PLATE_UNITS * HALF) + PLATE_RAISED}, "plate", name, OWN_NUMBERS));
    if (feature === RunFeature.Crates) for (const floor of [0, 1]) loose.push({shape: "crate", size: CRATE, x: middle, y: at(middle) + CRATE * (HALF + floor), angle: -Math.atan(SLOPE), section: name, takesNumbers: false});
    if (feature === RunFeature.Shapes) loose.push({shape: "capsule", size: BALL, x: left + CAPSULE_INSET, y: top - HEADROOM + BALL, angle: 0, section: name, takesNumbers: false});
    return {boards, loose, lifts, rails};
}
