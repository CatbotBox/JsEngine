import type {World} from "@jsengine/engine/core";

const NO_FRAME = -1;

export class FrameTime {
    private _frame = NO_FRAME;
    private _nowMs = 0;

    public constructor(private readonly world: World) {
    }

    public readonly now = (): number => {
        const {frameCount} = this.world.time;
        if (frameCount !== this._frame) {
            this._frame = frameCount;
            this._nowMs = this.world.platform.now();
        }
        return this._nowMs;
    };
}
