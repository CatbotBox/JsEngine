import {pastObstacles} from "../../jobs/bots/pastObstacles";
import type {WalkingBot} from "../../jobs/bots/pastObstacles";
import type {PipePlace, PipeShape} from "../pipeComponents";

export interface WantedPipe {
    readonly column: number;
    readonly row: number;
    readonly shape: PipeShape;
    readonly turns: number;
}

export interface BuilderView extends WalkingBot {
    readonly tick: number;
    readonly hasWrench: boolean;
    readonly peg: SpotToGo;
    readonly chosen: PipeShape;
    readonly places: readonly SeenPipePlace[];
    readonly valve: SpotToGo;
    readonly wanted: readonly WantedPipe[];
}

export interface SpotToGo {
    readonly x: number;
    readonly y: number;
}

export interface SeenPipePlace extends SpotToGo, Pick<PipePlace, "column" | "row" | "shape" | "turns"> {
}

export interface BuilderPush extends SpotToGo {
    readonly uses: boolean;
    readonly changesShape: boolean;
}

const AT_SPOT_UNITS = 0.6;
const TICKS_BETWEEN_PRESSES = 12;

export function builderPush(view: BuilderView): BuilderPush {
    const {tick, x, y, hasWrench, peg, chosen, places, valve, wanted} = view, presses = tick % TICKS_BETWEEN_PRESSES === 0;
    const isRight = (place: SeenPipePlace, pipe: WantedPipe): boolean => place.shape === pipe.shape && place.turns === pipe.turns;
    const job = wanted.map(pipe => ({pipe, place: places.find(({column, row}) => column === pipe.column && row === pipe.row)})).find(({pipe, place}) => place !== undefined && !isRight(place, pipe));
    const goal = !hasWrench ? peg : job?.place ?? valve, distance = Math.hypot(goal.x - x, goal.y - y);
    if (distance > AT_SPOT_UNITS) return pastObstacles(view, {x: (goal.x - x) / distance, y: (goal.y - y) / distance, uses: false, changesShape: false});
    const needsShape = hasWrench && job !== undefined && chosen !== job.pipe.shape;
    return {x: 0, y: 0, uses: presses && !needsShape, changesShape: presses && needsShape};
}
