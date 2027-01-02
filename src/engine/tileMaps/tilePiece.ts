import type {TileRectangle} from "./tileRectangle";

export const PIECE_TILES = 16;
export const EMPTY_LETTER = ".";
export const EMPTY_PIECE_ROW = EMPTY_LETTER.repeat(PIECE_TILES);
export const FARTHEST_TILE = 2 ** 20;

export const TILES_IN_PIECE = PIECE_TILES * PIECE_TILES;
export const EMPTY_LETTERS: readonly string[] = new Array<string>(TILES_IN_PIECE).fill(EMPTY_LETTER);

const TILES_ACROSS_WORLD = 2 * FARTHEST_TILE;
const NO_TILES = 0;

export function cellOf(column: number, row: number): number {
    return (row + FARTHEST_TILE) * TILES_ACROSS_WORLD + column + FARTHEST_TILE;
}

export function columnOfCell(cell: number): number {
    return cell % TILES_ACROSS_WORLD - FARTHEST_TILE;
}

export function rowOfCell(cell: number): number {
    return Math.floor(cell / TILES_ACROSS_WORLD) - FARTHEST_TILE;
}

export function isInWorld(column: number, row: number): boolean {
    return column >= -FARTHEST_TILE && column < FARTHEST_TILE && row >= -FARTHEST_TILE && row < FARTHEST_TILE;
}

export function pieceAlong(tile: number): number {
    return Math.floor(tile / PIECE_TILES);
}

export class TilePiece {
    public version = 0;
    private readonly _letters: string[] = [...EMPTY_LETTERS];
    private _filled = NO_TILES;
    private _extent: TileRectangle | undefined;

    public constructor(public readonly column: number, public readonly row: number) {
    }

    public get isEmpty(): boolean {
        return this._filled === NO_TILES;
    }

    public get letters(): readonly string[] {
        return this._letters;
    }

    public replace(letters: readonly string[]): void {
        this._filled = NO_TILES;
        for (let index = 0; index < TILES_IN_PIECE; index++) {
            const letter = this._letters[index] = letters[index];
            if (letter !== EMPTY_LETTER) this._filled++;
        }
        this._extent = undefined;
    }

    public letterAt(x: number, y: number): string {
        return this._letters[y * PIECE_TILES + x];
    }

    public rowText(y: number, from: number, to: number): string {
        return this._letters.slice(y * PIECE_TILES + from, y * PIECE_TILES + to).join("");
    }

    public put(x: number, y: number, letter: string): void {
        const index = y * PIECE_TILES + x;
        this._filled += Number(letter !== EMPTY_LETTER) - Number(this._letters[index] !== EMPTY_LETTER);
        this._letters[index] = letter;
        this._extent = undefined;
    }

    public get extent(): TileRectangle {
        return this._extent ??= this.findExtent();
    }

    private findExtent(): TileRectangle {
        let left = PIECE_TILES, top = PIECE_TILES, right = -1, bottom = -1;
        this._letters.forEach((letter, index) => {
            if (letter === EMPTY_LETTER) return;
            const x = index % PIECE_TILES, y = Math.floor(index / PIECE_TILES);
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = y;
        });
        return {firstColumn: this.column * PIECE_TILES + left, firstRow: this.row * PIECE_TILES + top, columns: Math.max(0, right - left + 1), rows: Math.max(0, bottom - top + 1)};
    }
}
