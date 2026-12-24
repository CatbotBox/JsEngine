type Fields = Readonly<Record<string, unknown>>;

export class DrawnSettings {
    private _settings: object | undefined;
    private readonly _values = new Map<string, unknown>();

    public remember(settings: object): void {
        if (settings !== this._settings) this._values.clear();
        this._settings = settings;
        for (const field in settings) this._values.set(field, (settings as Fields)[field]);
    }

    public drawsSame(settings: object): boolean {
        if (settings !== this._settings) return false;
        for (const field in settings) if (this._values.get(field) !== (settings as Fields)[field]) return false;
        return true;
    }
}
