import {MS_PER_SECOND} from "../../../src/engine/math/units";

const TICKS_PER_SECOND = 60;
const NEXT_TASK_DELAY_MS = 0;

export const FRAME_MS = MS_PER_SECOND / TICKS_PER_SECOND;

export function nextTask(): Promise<void> {
    return new Promise(done => setTimeout(done, NEXT_TASK_DELAY_MS));
}
