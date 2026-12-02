const ERROR_SCALE = 2;

export class UiLineWalk {
    public x = 0;
    public y = 0;
    private _endX = 0;
    private _endY = 0;
    private _stepX = 0;
    private _stepY = 0;
    private _deltaX = 0;
    private _deltaY = 0;
    private _error = 0;
    private _started = false;

    public begin(x0: number, y0: number, x1: number, y1: number): this {
        const startX = Math.floor(x0), startY = Math.floor(y0);
        this._endX = Math.floor(x1);
        this._endY = Math.floor(y1);
        this._deltaX = Math.abs(this._endX - startX);
        this._deltaY = -Math.abs(this._endY - startY);
        this._stepX = startX < this._endX ? 1 : -1;
        this._stepY = startY < this._endY ? 1 : -1;
        this._error = this._deltaX + this._deltaY;
        this.x = startX;
        this.y = startY;
        this._started = false;
        return this;
    }

    public next(): boolean {
        if (!this._started) {
            this._started = true;
            return true;
        }
        if (this.x === this._endX && this.y === this._endY) return false;
        const doubled = ERROR_SCALE * this._error;
        if (doubled >= this._deltaY) {
            this._error += this._deltaY;
            this.x += this._stepX;
        }
        if (doubled <= this._deltaX) {
            this._error += this._deltaX;
            this.y += this._stepY;
        }
        return true;
    }
}
