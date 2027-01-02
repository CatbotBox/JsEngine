import type {TileArea} from "../tileArea";
import type {TileMap} from "../tileMap";
import {cellOf, EMPTY_LETTER, PIECE_TILES, pieceAlong, TILES_IN_PIECE} from "../tilePiece";
import type {TileKnowledge} from "../tileSlide";
import {NO_TILE_INDEX} from "./tilePieceCodec";
import type {IndexedTile} from "./tilePieceCodec";

const NO_VIEWING = 0;
const NO_AREAS: readonly TileArea[] = [];
const ONE_TILE = 1;

interface ReceivedPiece {
    readonly column: number;
    readonly row: number;
    readonly tick: number;
    readonly tiles: Uint16Array;
}

export interface PredictedTile {
    readonly tick: number;
    readonly column: number;
    readonly row: number;
    readonly letter: string;
}

export interface RefusedTile {
    readonly map: TileMap;
    readonly column: number;
    readonly row: number;
    readonly shown: string | undefined;
}

export class ClientTileMap implements TileKnowledge {
    public newestSnapshotTick = 0;
    private _viewing = NO_VIEWING;
    private _map: TileMap | undefined;
    private _ownAreas = NO_AREAS;
    private _predicted: readonly PredictedTile[] = [];
    private readonly _received = new Map<number, ReceivedPiece>();
    private readonly _letters: string[] = new Array<string>(TILES_IN_PIECE).fill(EMPTY_LETTER);

    public get mapOrNone(): TileMap | undefined {
        return this._map;
    }

    public get pieceCount(): number {
        return this._received.size;
    }

    public isKnown(pieceColumn: number, pieceRow: number): boolean {
        const received = this._received.get(cellOf(pieceColumn, pieceRow));
        return received !== undefined && received.tick <= this.newestSnapshotTick;
    }

    public showOn(map: TileMap): void {
        if (map === this._map) return;
        this._map = map;
        this._ownAreas = map.pieceCount > 0 ? [...map.areas] : NO_AREAS;
        if (map.pieceCount > 0) map.areas = [];
        for (const received of this._received.values()) this.showWhole(received);
    }

    public leaveMap(): void {
        if (this._map !== undefined && this._ownAreas.length > 0) this._map.areas = [...this._ownAreas];
        this._map = undefined;
    }

    public startViewing(viewing: number): void {
        if (viewing === this._viewing) return;
        this._viewing = viewing;
        this._received.clear();
        this._predicted = [];
        if (this._map !== undefined && this._map.pieceCount > 0) this._map.areas = [];
    }

    public forget(column: number, row: number): void {
        this._received.delete(cellOf(column, row));
        this._predicted = this._predicted.filter(tile => pieceAlong(tile.column) !== column || pieceAlong(tile.row) !== row);
        this._map?.removePiece(column, row);
    }

    public receiveWhole(column: number, row: number, tiles: Uint16Array, tick: number): void {
        const key = cellOf(column, row), received = {column, row, tiles, tick: this._received.get(key)?.tick ?? tick};
        this._received.set(key, received);
        this.showWhole(received);
    }

    public receiveChanges(column: number, row: number, changed: readonly IndexedTile[]): boolean {
        const received = this._received.get(cellOf(column, row));
        if (received === undefined) return false;
        for (const {index, tile} of changed) {
            received.tiles[index] = tile;
            this.show(column * PIECE_TILES + index % PIECE_TILES, row * PIECE_TILES + Math.floor(index / PIECE_TILES));
        }
        return true;
    }

    public predict(tick: number, column: number, row: number, letter: string): void {
        if (!this.isKnown(pieceAlong(column), pieceAlong(row))) return;
        this._predicted = [...this._predicted, {tick, column, row, letter}];
        this.show(column, row);
    }

    public dropPredictedFrom(tick: number): void {
        this.dropPredicted(tile => tile.tick >= tick);
    }

    public answeredUpTo(tick: number): readonly RefusedTile[] {
        this.newestSnapshotTick = tick;
        return this.dropPredicted(tile => tile.tick <= tick);
    }

    private dropPredicted(isDropped: (tile: PredictedTile) => boolean): RefusedTile[] {
        const map = this._map, dropped = this._predicted.filter(isDropped), changed: RefusedTile[] = [];
        if (dropped.length === 0) return changed;
        this._predicted = this._predicted.filter(tile => !isDropped(tile));
        for (const {column, row} of dropped) {
            const shown = map?.tileIn(column, row)?.name;
            if (this.show(column, row)) changed.push({map: map!, column, row, shown});
        }
        return changed;
    }

    private indexIn(column: number, row: number): number {
        return (row - pieceAlong(row) * PIECE_TILES) * PIECE_TILES + column - pieceAlong(column) * PIECE_TILES;
    }

    private showWhole({column, row, tiles}: ReceivedPiece): void {
        const map = this._map, letters = this._letters;
        if (map === undefined) return;
        for (let index = 0; index < TILES_IN_PIECE; index++) letters[index] = this.letterOf(map, tiles[index]);
        for (const tile of this._predicted) if (pieceAlong(tile.column) === column && pieceAlong(tile.row) === row) letters[this.indexIn(tile.column, tile.row)] = tile.letter;
        map.putPiece(column, row, letters);
    }

    private show(column: number, row: number): boolean {
        const map = this._map, received = this._received.get(cellOf(pieceAlong(column), pieceAlong(row)));
        if (map === undefined || received === undefined) return false;
        let letter = this.letterOf(map, received.tiles[this.indexIn(column, row)]);
        for (const tile of this._predicted) if (tile.column === column && tile.row === row) letter = tile.letter;
        if (map.letterIn(column, row) === letter) return false;
        map.putRun(column, row, ONE_TILE, letter);
        return true;
    }

    private letterOf(map: TileMap, tile: number): string {
        return tile === NO_TILE_INDEX ? EMPTY_LETTER : map.tileSet?.tiles[tile - 1]?.letter ?? EMPTY_LETTER;
    }
}
