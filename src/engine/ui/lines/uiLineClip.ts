const START = 0;
const END = 1;

export class ClippedLine {
    public x0 = 0;
    public y0 = 0;
    public x1 = 0;
    public y1 = 0;
    private _enter = START;
    private _leave = END;

    public clip(x0: number, y0: number, x1: number, y1: number, left: number, top: number, right: number, bottom: number): boolean {
        if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(x1) || !Number.isFinite(y1)) return false;
        const dx = x1 - x0, dy = y1 - y0;
        this._enter = START;
        this._leave = END;
        if (!this.narrow(-dx, x0 - left) || !this.narrow(dx, right - x0) || !this.narrow(-dy, y0 - top) || !this.narrow(dy, bottom - y0)) return false;
        this.x0 = x0 + this._enter * dx;
        this.y0 = y0 + this._enter * dy;
        this.x1 = x0 + this._leave * dx;
        this.y1 = y0 + this._leave * dy;
        return true;
    }

    private narrow(towardEdge: number, room: number): boolean {
        if (towardEdge === 0) return room >= 0;
        const at = room / towardEdge;
        if (towardEdge < 0) {
            if (at > this._leave) return false;
            if (at > this._enter) this._enter = at;
        } else {
            if (at < this._enter) return false;
            if (at < this._leave) this._leave = at;
        }
        return true;
    }
}
