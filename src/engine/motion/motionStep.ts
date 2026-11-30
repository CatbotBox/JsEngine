import {Resource} from "../core/resource";

const NO_TICK = -1;

export class MotionStep extends Resource {
    public stepSeconds = 0;
    public tick = NO_TICK;
}
