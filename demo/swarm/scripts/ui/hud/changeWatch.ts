export class ChangeWatch {
    private readonly _seen: unknown[] = [];
    private _next = 0;
    private _changed = false;

    public see(value: unknown): void {
        if (this._next >= this._seen.length || this._seen[this._next] !== value) {
            this._seen[this._next] = value;
            this._changed = true;
        }
        this._next++;
    }

    public forget(): void {
        this._seen.length = 0;
    }

    public takeChanged(): boolean {
        const changed = this._changed;
        this._next = 0;
        this._changed = false;
        return changed;
    }
}
