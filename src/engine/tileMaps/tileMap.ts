import {Component} from "../core/component";
import {LocalToWorld} from "../translation/localToWorld";
import type {TileKind, TileSet} from "./tileSet";

export const NO_CELL = -1;
export const CHUNK_TILES = 16;

export const EMPTY_LETTER = ".";
const NOWHERE = 0;
const NO_VERSION = 0;
const NEIGHBOUR_TILES = 1;
const FIRST_NUMBER = 0;

export interface TileChange {
    readonly cell: number;
    readonly tile: string | undefined;
}

export interface LetterChange {
    readonly cell: number;
    readonly letter: string;
}

export class TileMap extends Component {
    static override readonly requires = [LocalToWorld];

    public tileSet: TileSet | undefined;
    public firstColumn = FIRST_NUMBER;
    public firstRow = FIRST_NUMBER;
    public leftUnits = NOWHERE;
    public topUnits = NOWHERE;
    private _letters: string[] = [];
    private _columns = 0;
    private _version = NO_VERSION;
    private _chunkVersions = new Uint32Array(0);
    private _rowsOrUndefined: string[] | undefined;

    public get rows(): string[] {
        return this._rowsOrUndefined ??= Array.from({length: this.rowCount}, (_, row) => this._letters.slice(row * this._columns, (row + 1) * this._columns).join(""));
    }

    public set rows(rows: string[]) {
        const letters = rows.map(row => [...row]);
        this._columns = letters.reduce((longest, row) => Math.max(longest, row.length), 0);
        this._letters = letters.flatMap(row => Array.from({length: this._columns}, (_, column) => row[column] ?? EMPTY_LETTER));
        this._rowsOrUndefined = [...rows];
        this._version++;
        this._chunkVersions = new Uint32Array(this.chunkColumns * this.chunkRows).fill(this._version);
    }

    public get columns(): number {
        return this._columns;
    }

    public get rowCount(): number {
        return this._columns === 0 ? 0 : this._letters.length / this._columns;
    }

    public get chunkColumns(): number {
        return Math.ceil(this._columns / CHUNK_TILES);
    }

    public get chunkRows(): number {
        return Math.ceil(this.rowCount / CHUNK_TILES);
    }

    public get version(): number {
        return this._version;
    }

    public chunkVersion(chunk: number): number {
        return this._chunkVersions[chunk];
    }

    public cellIn(column: number, row: number): number {
        const x = column - this.firstColumn, y = row - this.firstRow;
        return x >= 0 && y >= 0 && x < this._columns && y < this.rowCount ? y * this._columns + x : NO_CELL;
    }

    public cellAt(xUnits: number, yUnits: number): number {
        const tileSet = this.tileSet;
        if (tileSet === undefined) return NO_CELL;
        return this.cellIn(Math.floor((xUnits - this.leftUnits) / tileSet.tileWidthUnits), Math.floor((yUnits - this.topUnits) / tileSet.tileHeightUnits));
    }

    public tileAt(cell: number): TileKind | undefined {
        const letter = this._letters[cell];
        return letter === undefined ? undefined : this.tileSet?.kindWithLetter(letter);
    }

    public letterAt(cell: number): string {
        return this._letters[cell] ?? EMPTY_LETTER;
    }

    public setTile(cell: number, tile: string | undefined): void {
        this.change([{cell, tile}]);
    }

    public change(changes: readonly TileChange[]): readonly TileChange[] {
        const letters = changes.map(({cell, tile}) => ({cell, letter: this.letterOf(tile)})), before = changes.map(({cell}) => ({cell, tile: this.tileAt(cell)?.name}));
        this.putLetters(letters);
        return before.reverse();
    }

    public putLetters(changes: readonly LetterChange[]): void {
        this._version++;
        this._rowsOrUndefined = undefined;
        for (const {cell, letter} of changes) {
            if (this._letters[cell] === undefined) continue;
            this._letters[cell] = letter;
            this.markAround(cell % this._columns, Math.floor(cell / this._columns));
        }
    }

    private letterOf(tile: string | undefined): string {
        if (tile === undefined) return EMPTY_LETTER;
        const kind = this.tileSet?.kindNamed(tile);
        if (kind === undefined) throw new Error(`TileMap: its tile set has no tile "${tile}"`);
        return kind.letter;
    }

    private markAround(x: number, y: number): void {
        const lastX = Math.min(this._columns - 1, x + NEIGHBOUR_TILES), lastY = Math.min(this.rowCount - 1, y + NEIGHBOUR_TILES);
        for (let row = Math.max(0, y - NEIGHBOUR_TILES); row <= lastY; row++) {
            for (let column = Math.max(0, x - NEIGHBOUR_TILES); column <= lastX; column++) {
                this._chunkVersions[Math.floor(row / CHUNK_TILES) * this.chunkColumns + Math.floor(column / CHUNK_TILES)] = this._version;
            }
        }
    }
}
