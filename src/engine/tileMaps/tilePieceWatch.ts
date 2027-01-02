import type {TileMap} from "./tileMap";
import {cellOf, columnOfCell, EMPTY_LETTERS, rowOfCell} from "./tilePiece";
import type {TilePiece} from "./tilePiece";

const NO_VERSION = -1;

export interface ChangedTile {
    readonly index: number;
    readonly letter: string;
}

export interface ChangedTilePiece {
    readonly column: number;
    readonly row: number;
    readonly letters: readonly string[];
    readonly tiles: readonly ChangedTile[];
}

interface SeenPiece {
    version: number;
    readonly letters: string[];
}

export class TilePieceWatch {
    private readonly _seen = new Map<number, SeenPiece>();
    private _seenVersion = NO_VERSION;

    public constructor(private readonly _map: TileMap) {
        this.takeChanged();
    }

    public takeChanged(): readonly ChangedTilePiece[] {
        const map = this._map, changed: ChangedTilePiece[] = [];
        if (map.version === this._seenVersion) return changed;
        this._seenVersion = map.version;
        for (const piece of map.pieces) this.compare(piece, changed);
        for (const [key, seen] of this._seen) this.compareMissing(key, seen, changed);
        return changed;
    }

    private compare(piece: TilePiece, changed: ChangedTilePiece[]): void {
        const key = cellOf(piece.column, piece.row);
        let seen = this._seen.get(key);
        if (seen?.version === piece.version) return;
        if (seen === undefined) this._seen.set(key, seen = {version: NO_VERSION, letters: [...EMPTY_LETTERS]});
        seen.version = piece.version;
        this.note(piece.column, piece.row, seen.letters, piece.letters, changed);
    }

    private compareMissing(key: number, seen: SeenPiece, changed: ChangedTilePiece[]): void {
        const column = columnOfCell(key), row = rowOfCell(key);
        if (this._map.pieceIn(column, row) !== undefined) return;
        this.note(column, row, seen.letters, EMPTY_LETTERS, changed);
        this._seen.delete(key);
    }

    private note(column: number, row: number, before: string[], now: readonly string[], changed: ChangedTilePiece[]): void {
        const tiles: ChangedTile[] = [];
        for (let index = 0; index < now.length; index++) {
            if (before[index] === now[index]) continue;
            before[index] = now[index];
            tiles.push({index, letter: now[index]});
        }
        if (tiles.length > 0) changed.push({column, row, letters: before, tiles});
    }
}
