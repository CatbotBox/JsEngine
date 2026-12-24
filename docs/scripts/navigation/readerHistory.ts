export interface ReaderPlace {
    readonly address: string;
    readonly heading: string;
}

export interface TextPosition {
    readonly block: number;
    readonly fraction: number;
}

export interface HistoryEntry {
    readonly place: ReaderPlace;
    position: TextPosition | undefined;
}

export const NO_HEADING = "";
export const BACK = -1;
export const FORWARD = 1;

const FIRST_INDEX = 0;

export class ReaderHistory {
    private readonly _entries = new Map<number, HistoryEntry>();
    private _index = FIRST_INDEX;

    public constructor(start: ReaderPlace) {
        this._entries.set(FIRST_INDEX, {place: start, position: undefined});
    }

    public get index(): number {
        return this._index;
    }

    public get current(): HistoryEntry {
        return this._entries.get(this._index)!;
    }

    public get canGoBack(): boolean {
        return this._entries.has(this._index - 1);
    }

    public get canGoForward(): boolean {
        return this._entries.has(this._index + 1);
    }

    public visit(place: ReaderPlace): void {
        for (const index of [...this._entries.keys()]) if (index > this._index) this._entries.delete(index);
        this._entries.set(++this._index, {place, position: undefined});
    }

    public renew(): void {
        this._entries.set(this._index, {place: this.current.place, position: undefined});
    }

    public goTo(index: number, place: ReaderPlace): void {
        const known = this._entries.get(index)?.place;
        if (known?.address !== place.address || known.heading !== place.heading) this._entries.set(index, {place, position: undefined});
        this._index = index;
    }

    public step(steps: number): void {
        if (this._entries.has(this._index + steps)) this._index += steps;
    }

    public startAt(index: number): void {
        const entry = this.current;
        this._entries.clear();
        this._entries.set(index, entry);
        this._index = index;
    }
}
