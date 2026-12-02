import {MS_PER_SECOND} from "../math/units";

export class FrameRate {
    private _frames = 0;
    private _windowElapsedMs = 0;
    private _perSecond = 0;

    public get perSecond(): number {
        return this._perSecond;
    }

    public addFrame(frameDeltaMs: number, windowMs: number): boolean {
        if (frameDeltaMs <= 0) return false;
        this._frames++;
        this._windowElapsedMs += frameDeltaMs;
        if (this._windowElapsedMs < windowMs) return false;
        this._perSecond = this._frames * MS_PER_SECOND / this._windowElapsedMs;
        this._frames = 0;
        this._windowElapsedMs = 0;
        return true;
    }
}
