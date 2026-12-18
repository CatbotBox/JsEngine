import type {PixelFrame, PixelFrameArea} from "../pixelFrame";

const NO_CHANGES = 0;

function isWholePixel(value: number): boolean {
    return Number.isInteger(value);
}

function insideFrame(area: PixelFrameArea | undefined, frame: PixelFrame): area is PixelFrameArea {
    if (area === undefined || ![area.left, area.top, area.right, area.bottom].every(isWholePixel)) return false;
    return area.left >= 0 && area.top >= 0 && area.left <= area.right && area.top <= area.bottom && area.right <= frame.widthPx && area.bottom <= frame.heightPx;
}

export class UnshownPixelChanges {
    private _wholeFrame = true;
    private _left = NO_CHANGES;
    private _top = NO_CHANGES;
    private _right = NO_CHANGES;
    private _bottom = NO_CHANGES;

    public missed(frame: PixelFrame): void {
        this.add(frame);
    }

    public showAll(): void {
        this._wholeFrame = true;
    }

    public areaToShow(frame: PixelFrame): PixelFrameArea | undefined {
        this.add(frame);
        const area = this._wholeFrame ? undefined : {left: this._left, top: this._top, right: this._right, bottom: this._bottom};
        this._wholeFrame = false;
        this._left = this._top = this._right = this._bottom = NO_CHANGES;
        return area;
    }

    private add(frame: PixelFrame): void {
        const area = frame.changedArea;
        if (!insideFrame(area, frame)) {
            this._wholeFrame = true;
            return;
        }
        if (area.left >= area.right || area.top >= area.bottom) return;
        if (this._left >= this._right || this._top >= this._bottom) {
            this._left = area.left;
            this._top = area.top;
            this._right = area.right;
            this._bottom = area.bottom;
            return;
        }
        this._left = Math.min(this._left, area.left);
        this._top = Math.min(this._top, area.top);
        this._right = Math.max(this._right, area.right);
        this._bottom = Math.max(this._bottom, area.bottom);
    }
}
