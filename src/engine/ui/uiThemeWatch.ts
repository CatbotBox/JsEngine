export class UiThemeWatch<Theme extends object> {
    private readonly _keys: readonly (keyof Theme)[];
    private readonly _seen = new Map<keyof Theme, unknown>();
    private _source: Readonly<Theme> | undefined;

    public constructor(defaults: Readonly<Theme>) {
        this._keys = Object.keys(defaults) as (keyof Theme)[];
    }

    public differs(theme: Readonly<Theme>): boolean {
        return theme !== this._source || this._keys.some(key => this._seen.get(key) !== theme[key]);
    }

    public record(theme: Readonly<Theme>): void {
        this._source = theme;
        for (const key of this._keys) this._seen.set(key, theme[key]);
    }

    public changed(theme: Readonly<Theme>): boolean {
        if (!this.differs(theme)) return false;
        this.record(theme);
        return true;
    }
}
