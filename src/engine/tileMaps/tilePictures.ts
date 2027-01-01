import {SpriteImage} from "../rendering/2d/spriteImage";
import {spriteImageRegion} from "../rendering/2d/spriteImageTransforms";
import {CHUNK_TILES} from "./tileMap";
import type {TileMap} from "./tileMap";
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

export interface ChunkPicture {
    readonly version: number;
    readonly image: SpriteImage | undefined;
    readonly animated: readonly AnimatedTile[];
}

function continues(map: TileMap, kind: TileKind, column: number, row: number): boolean {
    const cell = map.cellIn(column, row);
    return cell < 0 || map.tileAt(cell) === kind;
}

function pictureCellOf(map: TileMap, kind: TileKind, column: number, row: number): number {
    if (!kind.edges) return kind.cell;
    return kind.cell + NEIGHBOURS.reduce((edges, {x, y, edge}) => edges + (continues(map, kind, column + x, row + y) ? edge : NO_EDGE), NO_EDGE);
}

export function sampleCellOf({cell, edges}: TileKind): number {
    return edges ? cell + EVERY_EDGE : cell;
}

export class TilePictures {
    private readonly _byCell = new Map<number, SpriteImage>();
    private readonly _sheetColumns: number;

    public constructor(private readonly tileSet: TileSet, public readonly sheet: SpriteImage) {
        this._sheetColumns = Math.max(1, Math.floor(sheet.sizeX / tileSet.tileWidthPx));
    }

    public pictureOf(cell: number): SpriteImage {
        let picture = this._byCell.get(cell);
        if (picture === undefined) {
            const {tileWidthPx, tileHeightPx} = this.tileSet;
            this._byCell.set(cell, picture = spriteImageRegion(this.sheet, this.leftPxOf(cell), this.topPxOf(cell), tileWidthPx, tileHeightPx));
        }
        return picture;
    }

    public chunkOf(map: TileMap, chunkColumn: number, chunkRow: number): ChunkPicture {
        const {tileWidthPx, tileHeightPx} = this.tileSet, left = chunkColumn * CHUNK_TILES, top = chunkRow * CHUNK_TILES, firstColumn = map.firstColumn + left, firstRow = map.firstRow + top;
        const columns = Math.min(CHUNK_TILES, map.columns - left), rows = Math.min(CHUNK_TILES, map.rowCount - top);
        const rowBytes = columns * tileWidthPx * RGBA_BYTES, rgba = new Uint8Array(rowBytes * rows * tileHeightPx), animated: AnimatedTile[] = [];
        let isEmpty = true;
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                const kind = map.tileAt(map.cellIn(firstColumn + column, firstRow + row));
                if (kind === undefined) continue;
                const cell = pictureCellOf(map, kind, firstColumn + column, firstRow + row);
                if (kind.frames > ONE_FRAME) {
                    animated.push({column: left + column, row: top + row, kind, firstCell: cell});
                    continue;
                }
                isEmpty = false;
                this.copyCell(cell, rgba, row * tileHeightPx * rowBytes + column * tileWidthPx * RGBA_BYTES, rowBytes);
            }
        }
        const image = isEmpty ? undefined : SpriteImage.fromPixels(columns * tileWidthPx, rows * tileHeightPx, rgba, this.sheet.pixelsPerUnit);
        return {version: map.chunkVersion(chunkRow * map.chunkColumns + chunkColumn), image, animated};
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
