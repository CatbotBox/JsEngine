import {Component} from "../core/component";
import {LocalToWorld} from "../translation/localToWorld";
import {tileArea} from "./tileArea";
import type {TileArea} from "./tileArea";
import {cellOf, columnOfCell, EMPTY_LETTER, EMPTY_PIECE_ROW, isInWorld, PIECE_TILES, pieceAlong, rowOfCell, TilePiece} from "./tilePiece";
import {NO_RECTANGLE, rectangleAround} from "./tileRectangle";
import type {TileRectangle} from "./tileRectangle";
import type {TileKind, TileSet} from "./tileSet";

export const NO_CELL = -1;

const AREA_PIECES = 32;
const NOWHERE = 0;
const NO_VERSION = 0;
const ONE_TILE = 1;
const NEIGHBOUR_TILES = 1;

export interface TileChange {
    readonly cell: number;
    readonly tile: string | undefined;
}

export class TileMap extends Component {
    static override readonly requires = [LocalToWorld];

    public tileSet: TileSet | undefined;
    public leftUnits = NOWHERE;
    public topUnits = NOWHERE;
    private _pieces = new Map<number, TilePiece>();
    private _version = NO_VERSION;
    private _replacedVersion = NO_VERSION;
    private _latest: TilePiece | undefined;
    private _areas: TileArea[] | undefined;
    private _extent: TileRectangle | undefined;

    public get areas(): TileArea[] {
        return this._areas ??= this.writtenAreas();
    }

    public set areas(areas: TileArea[]) {
        this._pieces = new Map();
        this._latest = undefined;
        this._replacedVersion = ++this._version;
        for (const {column, row, rows} of areas) rows.forEach((text, y) => [...text].forEach((letter, x) => {
            if (letter !== EMPTY_LETTER && isInWorld(column + x, row + y)) this.write(column + x, row + y, letter);
        }));
        for (const piece of this._pieces.values()) piece.version = this._version;
        this.forgetShape();
    }

    public get pieces(): Iterable<TilePiece> {
        return this._pieces.values();
    }

    public get pieceCount(): number {
        return this._pieces.size;
    }

    public get version(): number {
        return this._version;
    }

    public get replacedVersion(): number {
        return this._replacedVersion;
    }

    public get extent(): TileRectangle {
        if (this._extent !== undefined) return this._extent;
        let extent = NO_RECTANGLE;
        for (const piece of this._pieces.values()) if (!piece.isEmpty) extent = rectangleAround(extent, piece.extent);
        return this._extent = extent;
    }

    public pieceIn(pieceColumn: number, pieceRow: number): TilePiece | undefined {
        const latest = this._latest;
        if (latest?.column === pieceColumn && latest.row === pieceRow) return latest;
        const piece = this._pieces.get(cellOf(pieceColumn, pieceRow));
        if (piece !== undefined) this._latest = piece;
        return piece;
    }

    public cellIn(column: number, row: number): number {
        return isInWorld(column, row) ? cellOf(column, row) : NO_CELL;
    }

    public cellAt(xUnits: number, yUnits: number): number {
        const tileSet = this.tileSet;
        if (tileSet === undefined) return NO_CELL;
        return this.cellIn(Math.floor((xUnits - this.leftUnits) / tileSet.tileWidthUnits), Math.floor((yUnits - this.topUnits) / tileSet.tileHeightUnits));
    }

    public letterIn(column: number, row: number): string {
        const pieceColumn = pieceAlong(column), pieceRow = pieceAlong(row);
        return this.pieceIn(pieceColumn, pieceRow)?.letterAt(column - pieceColumn * PIECE_TILES, row - pieceRow * PIECE_TILES) ?? EMPTY_LETTER;
    }

    public tileIn(column: number, row: number): TileKind | undefined {
        const letter = this.letterIn(column, row);
        return letter === EMPTY_LETTER ? undefined : this.tileSet?.kindWithLetter(letter);
    }

    public tileAt(cell: number): TileKind | undefined {
        return cell === NO_CELL ? undefined : this.tileIn(columnOfCell(cell), rowOfCell(cell));
    }

    public setTile(cell: number, tile: string | undefined): void {
        this.change([{cell, tile}]);
    }

    public change(changes: readonly TileChange[]): readonly TileChange[] {
        const letters = changes.map(({tile}) => this.letterOf(tile)), before = changes.map(({cell}) => ({cell, tile: this.tileAt(cell)?.name}));
        changes.forEach(({cell}, index) => {
            if (cell !== NO_CELL) this.putRun(columnOfCell(cell), rowOfCell(cell), ONE_TILE, letters[index]);
        });
        return before.reverse();
    }

    public putRun(column: number, row: number, length: number, letter: string): void {
        this._version++;
        this.forgetShape();
        for (let at = column; at < column + length; at++) this.write(at, row, letter);
        for (let pieceRow = pieceAlong(row - NEIGHBOUR_TILES); pieceRow <= pieceAlong(row + NEIGHBOUR_TILES); pieceRow++) {
            for (let pieceColumn = pieceAlong(column - NEIGHBOUR_TILES); pieceColumn <= pieceAlong(column + length); pieceColumn++) {
                const piece = this.pieceIn(pieceColumn, pieceRow);
                if (piece !== undefined) piece.version = this._version;
            }
        }
    }

    public putPiece(pieceColumn: number, pieceRow: number, letters: readonly string[]): void {
        this._version++;
        this.forgetShape();
        let piece = this.pieceIn(pieceColumn, pieceRow);
        if (piece === undefined) this._pieces.set(cellOf(pieceColumn, pieceRow), piece = this._latest = new TilePiece(pieceColumn, pieceRow));
        piece.replace(letters);
        this.renewAround(pieceColumn, pieceRow);
    }

    public removePiece(pieceColumn: number, pieceRow: number): void {
        if (!this._pieces.delete(cellOf(pieceColumn, pieceRow))) return;
        this._latest = undefined;
        this._replacedVersion = ++this._version;
        this.forgetShape();
        this.renewAround(pieceColumn, pieceRow);
    }

    private renewAround(pieceColumn: number, pieceRow: number): void {
        for (let row = pieceRow - 1; row <= pieceRow + 1; row++) {
            for (let column = pieceColumn - 1; column <= pieceColumn + 1; column++) {
                const piece = this.pieceIn(column, row);
                if (piece !== undefined) piece.version = this._version;
            }
        }
    }

    private write(column: number, row: number, letter: string): void {
        const pieceColumn = pieceAlong(column), pieceRow = pieceAlong(row);
        let piece = this.pieceIn(pieceColumn, pieceRow);
        if (piece === undefined) {
            if (letter === EMPTY_LETTER) return;
            this._pieces.set(cellOf(pieceColumn, pieceRow), piece = this._latest = new TilePiece(pieceColumn, pieceRow));
        }
        piece.put(column - pieceColumn * PIECE_TILES, row - pieceRow * PIECE_TILES, letter);
    }

    private forgetShape(): void {
        this._areas = undefined;
        this._extent = undefined;
    }

    private writtenAreas(): TileArea[] {
        const extents = new Map<number, TileRectangle>();
        for (const piece of this._pieces.values()) {
            if (piece.isEmpty) continue;
            const area = cellOf(Math.floor(piece.column / AREA_PIECES), Math.floor(piece.row / AREA_PIECES));
            extents.set(area, rectangleAround(extents.get(area) ?? NO_RECTANGLE, piece.extent));
        }
        return [...extents].sort(([a], [b]) => a - b).map(([, {firstColumn, firstRow, columns, rows}]) => tileArea(
            Array.from({length: rows}, (_, y) => this.textOf(firstColumn, firstRow + y, columns)), firstColumn, firstRow));
    }

    private textOf(firstColumn: number, row: number, columns: number): string {
        const pieceRow = pieceAlong(row), y = row - pieceRow * PIECE_TILES, endColumn = firstColumn + columns;
        let text = "";
        for (let pieceColumn = pieceAlong(firstColumn); pieceColumn * PIECE_TILES < endColumn; pieceColumn++) {
            const start = pieceColumn * PIECE_TILES, from = Math.max(0, firstColumn - start), to = Math.min(PIECE_TILES, endColumn - start);
            text += this.pieceIn(pieceColumn, pieceRow)?.rowText(y, from, to) ?? EMPTY_PIECE_ROW.slice(from, to);
        }
        let end = text.length;
        while (text[end - 1] === EMPTY_LETTER) end--;
        return text.slice(0, end);
    }

    private letterOf(tile: string | undefined): string {
        if (tile === undefined) return EMPTY_LETTER;
        const kind = this.tileSet?.kindNamed(tile);
        if (kind === undefined) throw new Error(`TileMap: its tile set has no tile "${tile}"`);
        return kind.letter;
    }
}
