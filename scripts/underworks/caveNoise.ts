import type {Random} from "../../src/engine/math";

const SMOOTH_A = 3;
const SMOOTH_B = 2;

function smooth(share: number): number {
    return share * share * (SMOOTH_A - SMOOTH_B * share);
}

export class CaveNoise {
    private readonly _values: readonly number[];
    private readonly _side: number;

    public constructor(random: Random, sideTiles: number, private readonly _tilesPerPatch: number) {
        this._side = Math.ceil(sideTiles / _tilesPerPatch) + 2;
        this._values = Array.from({length: this._side * this._side}, () => random.next());
    }

    public at(x: number, y: number): number {
        const column = Math.floor(x / this._tilesPerPatch), row = Math.floor(y / this._tilesPerPatch);
        const right = smooth(x / this._tilesPerPatch - column), down = smooth(y / this._tilesPerPatch - row);
        const value = (dx: number, dy: number): number => this._values[(row + dy) * this._side + column + dx];
        const top = value(0, 0) + (value(1, 0) - value(0, 0)) * right, bottom = value(0, 1) + (value(1, 1) - value(0, 1)) * right;
        return top + (bottom - top) * down;
    }
}
