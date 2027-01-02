import {fnv1a32} from "../../network/fnv1a32";
import {SAVED_COUNT, SAVED_TEXT, savedList, savedMap, savedRecord} from "../../saveData/savedShapes";
import {savedCollection} from "../../savedWorlds/savedCollection";
import type {SavedWorld} from "../../savedWorlds/savedWorld";
import type {TileMap} from "../tileMap";
import {EMPTY_LETTER, EMPTY_LETTERS} from "../tilePiece";
import {TilePieceWatch} from "../tilePieceWatch";

export const SAVED_TILE_PIECES = savedCollection("tilePieces", savedMap(savedList(SAVED_COUNT)));
export const SAVED_TILE_MAPS = savedCollection("tileMaps", savedRecord({edition: SAVED_COUNT, pieces: savedMap(SAVED_TEXT)}));
export const TILE_COLLECTIONS = [SAVED_TILE_PIECES, SAVED_TILE_MAPS] as const;

const FIRST_EDITION = 1;
const SAME_MAP_SHARE = 0.5;
const NO_TILE_NAME = "";
const NAME_SEPARATOR = "\0";
const KEY_SEPARATOR = "/";
const PLAIN_PIECE_MARK = "plain-";
const HEXADECIMAL = 16;
const NO_PIECES: ReadonlyMap<string, string> = new Map();

type TileNames = readonly string[];

function pieceKey(column: number, row: number): string {
    return `${column}${KEY_SEPARATOR}${row}`;
}

function markOf(names: TileNames): string {
    const hash = fnv1a32(new TextEncoder().encode(names.join(NAME_SEPARATOR))).toString(HEXADECIMAL);
    return names.every(name => name === names[0]) ? PLAIN_PIECE_MARK + hash : hash;
}

function isOtherMap(before: ReadonlyMap<string, string>, now: ReadonlyMap<string, string>): boolean {
    let compared = 0, same = 0;
    for (const key of new Set([...before.keys(), ...now.keys()])) {
        const old = before.get(key), mark = now.get(key);
        if ([old, mark].every(each => each === undefined || each.startsWith(PLAIN_PIECE_MARK))) continue;
        compared++;
        if (old === mark) same++;
    }
    return same < compared * SAME_MAP_SHARE;
}

export class SavedTileMap {
    public readonly edition: number;
    private readonly _shipped = new Map<string, TileNames>();
    private readonly _names = new Map<string, string>([[EMPTY_LETTER, NO_TILE_NAME]]);
    private readonly _watch: TilePieceWatch;

    public constructor(private readonly _saved: SavedWorld, private readonly _map: TileMap, private readonly _mapName: string) {
        for (const {letter, name} of _map.tileSet?.tiles ?? []) this._names.set(letter, name);
        for (const piece of _map.pieces) if (!piece.isEmpty) this._shipped.set(pieceKey(piece.column, piece.row), this.namesOf(piece.letters));
        this.edition = this.restoreChanges();
        this._watch = new TilePieceWatch(_map);
    }

    public saveChanges(): void {
        for (const {column, row, letters} of this._watch.takeChanged()) {
            const key = pieceKey(column, row), shipped = this._shipped.get(key), changed = new Map<string, number[]>();
            letters.forEach((letter, index) => {
                const name = this._names.get(letter) ?? NO_TILE_NAME;
                if (name === (shipped?.[index] ?? NO_TILE_NAME)) return;
                const indexes = changed.get(name);
                if (indexes === undefined) changed.set(name, [index]);
                else indexes.push(index);
            });
            if (changed.size === 0) this._saved.remove(SAVED_TILE_PIECES, this.recordKey(key));
            else this._saved.set(SAVED_TILE_PIECES, this.recordKey(key), changed);
        }
    }

    private restoreChanges(): number {
        const marks = new Map([...this._shipped].map(([key, names]) => [key, markOf(names)])), known = this._saved.get(SAVED_TILE_MAPS, this._mapName);
        const before = known?.pieces ?? NO_PIECES, isOther = known !== undefined && isOtherMap(before, marks), recordStart = this.recordKey("");
        const edition = known === undefined ? FIRST_EDITION : known.edition + Number(isOther);
        let dropped = 0;
        for (const recordKey of this._saved.keys(SAVED_TILE_PIECES)) {
            if (!recordKey.startsWith(recordStart)) continue;
            const key = recordKey.slice(recordStart.length);
            if (!isOther && before.get(key) === marks.get(key)) {
                this.putBack(key, this._saved.get(SAVED_TILE_PIECES, recordKey)!);
                continue;
            }
            this._saved.remove(SAVED_TILE_PIECES, recordKey);
            dropped++;
        }
        this._saved.set(SAVED_TILE_MAPS, this._mapName, {edition, pieces: marks});
        if (isOther) console.warn(`The map "${this._mapName}" is another one than before: what players changed on the old one is dropped (${dropped} pieces).`);
        else if (dropped > 0) console.warn(`The map "${this._mapName}" comes with changes: what players had changed in ${dropped} of its pieces is dropped.`);
        return edition;
    }

    private putBack(key: string, changed: ReadonlyMap<string, readonly number[]>): void {
        const [column, row] = key.split(KEY_SEPARATOR).map(Number), letters = [...this._map.pieceIn(column, row)?.letters ?? EMPTY_LETTERS];
        for (const [name, indexes] of changed) {
            const letter = name === NO_TILE_NAME ? EMPTY_LETTER : this._map.tileSet?.kindNamed(name)?.letter;
            if (letter !== undefined) for (const index of indexes) if (index < letters.length) letters[index] = letter;
        }
        this._map.putPiece(column, row, letters);
    }

    private namesOf(letters: readonly string[]): TileNames {
        return letters.map(letter => this._names.get(letter) ?? letter);
    }

    private recordKey(key: string): string {
        return `${this._mapName}${KEY_SEPARATOR}${key}`;
    }
}
