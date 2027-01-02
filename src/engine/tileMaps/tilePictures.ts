import {SpriteImage} from "../rendering/2d/spriteImage";
import {spriteImageRegion} from "../rendering/2d/spriteImageTransforms";
import type {TileMap} from "./tileMap";
import {PIECE_TILES} from "./tilePiece";
import type {TilePiece} from "./tilePiece";
import type {TileKind, TileSet} from "./tileSet";

const RGBA_BYTES = 4;
const ONE_FRAME = 1;
const NO_EDGE = 0;
const EVERY_EDGE = 15;
const NEIGHBOURS = [{x: 0, y: -1, edge: 1}, {x: 1, y: 0, edge: 2}, {x: 0, y: 1, edge: 4}, {x: -1, y: 0, edge: 8}] as const;

export interface AnimatedTile {
    readonly column: number;
    readonly row: number;
    readonly kind: TileKind;
    readonly firstCell: number;
}

export interface PiecePicture {
    readonly version: number;
    readonly image: SpriteImage | undefined;
    readonly animated: readonly AnimatedTile[];
}

function pictureCellOf(map: TileMap, kind: TileKind, column: number, row: number): number {
    if (!kind.edges) return kind.cell;
    return kind.cell + NEIGHBOURS.reduce((edges, {x, y, edge}) => edges + (map.tileIn(column + x, row + y) === kind ? edge : NO_EDGE), NO_EDGE);
}

export function sampleCellOf({cell, edges}: TileKind): number {
    return edges ? cell + EVERY_EDGE : cell;
}

export class TilePictures {
    private static readonly _ofTileSets = new WeakMap<TileSet, TilePictures>();

    private readonly _byCell = new Map<number, SpriteImage>();
    private readonly _sheetColumns: number;
    private readonly _tileWidthPx: number;
    private readonly _tileHeightPx: number;

    public constructor(private readonly tileSet: TileSet, public readonly sheet: SpriteImage) {
        this._tileWidthPx = tileSet.tileWidthPx;
        this._tileHeightPx = tileSet.tileHeightPx;
        this._sheetColumns = Math.max(1, Math.floor(sheet.sizeX / tileSet.tileWidthPx));
    }

    public static of(tileSet: TileSet): TilePictures | undefined {
        const {image} = tileSet, known = TilePictures._ofTileSets.get(tileSet);
        if (image === undefined) return undefined;
        if (known?.fits(tileSet) === true) return known;
        const pictures = new TilePictures(tileSet, image);
        TilePictures._ofTileSets.set(tileSet, pictures);
        return pictures;
    }

    private fits({image, tileWidthPx, tileHeightPx}: TileSet): boolean {
        return this.sheet === image && this._tileWidthPx === tileWidthPx && this._tileHeightPx === tileHeightPx;
    }

    public pictureOf(cell: number): SpriteImage {
        let picture = this._byCell.get(cell);
        if (picture === undefined) {
            const {tileWidthPx, tileHeightPx} = this.tileSet;
            this._byCell.set(cell, picture = spriteImageRegion(this.sheet, this.leftPxOf(cell), this.topPxOf(cell), tileWidthPx, tileHeightPx));
        }
        return picture;
    }

    public pieceOf(map: TileMap, {column: pieceColumn, row: pieceRow, version}: TilePiece): PiecePicture {
        const {tileWidthPx, tileHeightPx} = this.tileSet, firstColumn = pieceColumn * PIECE_TILES, firstRow = pieceRow * PIECE_TILES;
        const rowBytes = PIECE_TILES * tileWidthPx * RGBA_BYTES, rgba = new Uint8Array(rowBytes * PIECE_TILES * tileHeightPx), animated: AnimatedTile[] = [];
        let isEmpty = true;
        for (let row = 0; row < PIECE_TILES; row++) {
            for (let column = 0; column < PIECE_TILES; column++) {
                const kind = map.tileIn(firstColumn + column, firstRow + row);
                if (kind === undefined) continue;
                const cell = pictureCellOf(map, kind, firstColumn + column, firstRow + row);
                if (kind.frames > ONE_FRAME) {
                    animated.push({column: firstColumn + column, row: firstRow + row, kind, firstCell: cell});
                    continue;
                }
                isEmpty = false;
                this.copyCell(cell, rgba, row * tileHeightPx * rowBytes + column * tileWidthPx * RGBA_BYTES, rowBytes);
            }
        }
        const image = isEmpty ? undefined : SpriteImage.fromPixels(PIECE_TILES * tileWidthPx, PIECE_TILES * tileHeightPx, rgba, this.sheet.pixelsPerUnit);
        return {version, image, animated};
    }

    private copyCell(cell: number, rgba: Uint8Array, to: number, rowBytes: number): void {
        const {sizeX, rgba: from} = this.sheet, {tileWidthPx, tileHeightPx} = this.tileSet, left = this.leftPxOf(cell), top = this.topPxOf(cell);
        for (let y = 0; y < tileHeightPx; y++) {
            const start = ((top + y) * sizeX + left) * RGBA_BYTES;
            rgba.set(from.subarray(start, start + tileWidthPx * RGBA_BYTES), to + y * rowBytes);
        }
    }

    private leftPxOf(cell: number): number {
        return cell % this._sheetColumns * this.tileSet.tileWidthPx;
    }

    private topPxOf(cell: number): number {
        return Math.floor(cell / this._sheetColumns) * this.tileSet.tileHeightPx;
    }
}
