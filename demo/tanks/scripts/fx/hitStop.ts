import {Resource} from "@jsengine/engine/core";

const NO_FRAMES = 0;

export class HitStop extends Resource {
    private _framesLeft = NO_FRAMES;
    private _holdingThisFrame = false;

    public get framesLeft(): number {
        return this._framesLeft;
    }

    public get isHoldingThisFrame(): boolean {
        return this._holdingThisFrame;
    }

    public get willHoldThisFrame(): boolean {
        return this._framesLeft > NO_FRAMES;
    }

    public start(frames: number): void {
        this._framesLeft = Math.max(this._framesLeft, frames);
    }

    public cancel(): void {
        this._framesLeft = NO_FRAMES;
    }

    public advanceFrame(): boolean {
        this._holdingThisFrame = this._framesLeft > NO_FRAMES;
        if (this._holdingThisFrame) this._framesLeft--;
        return this._holdingThisFrame;
    }
}
