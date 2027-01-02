import {Resource} from "../../core/resource";

export const TOUCH_RECT_FIELDS = 4;

const NO_VERSION = 0;
const WHOLE_SCREEN: readonly number[] = [0, 0, 1, 1];

export class UiTouchTargets extends Resource {
    private _rects: readonly number[] = [];
    private _version = NO_VERSION;

    public get rects(): readonly number[] {
        return this._rects;
    }

    public get version(): number {
        return this._version;
    }

    public show(rects: readonly number[]): void {
        if (rects.length === this._rects.length && rects.every((value, index) => value === this._rects[index])) return;
        this._rects = [...rects];
        this._version++;
    }

    public takeWholeScreen(): void {
        this.show(WHOLE_SCREEN);
    }
}
