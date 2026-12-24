import type {ShapeRecords} from "../physics/shapeRecords";
import {TileCells} from "./tileCells";
import type {TileMap} from "./tileMap";
import type {TileKind} from "./tileSet";

export const SHAPE_TILES = 5;

const HALF_DEPTH_UNITS = 1000;
const DEPTHS_TOLD_APART = 1024;
const SOLID = 1;

export class TileSolids extends TileCells {
    private _changes = 0;
    private _hasChanged = false;

    public override read(map: TileMap, left: number, top: number): void {
        this._hasChanged = false;
        super.read(map, left, top);
        if (this._hasChanged) this._changes = (this._changes + 1) % DEPTHS_TOLD_APART;
    }

    protected override valueOf(tile: TileKind | undefined): number {
        return tile?.solid === true ? SOLID : 0;
    }

    protected override onTileChanged(): void {
        this._hasChanged = true;
    }

    public isSolid(column: number, row: number): boolean {
        return this.hasTile(column, row) && this.valueIn(column, row) === SOLID;
    }

    public areSolid(firstColumn: number, firstRow: number, lastColumn: number, lastRow: number): boolean {
        for (let row = firstRow; row <= lastRow; row++) for (let column = firstColumn; column <= lastColumn; column++) if (!this.isSolid(column, row)) return false;
        return true;
    }

    public columnAt(x: number): number {
        return Math.floor((x - this.left) / this.tileWidth);
    }

    public rowAt(y: number): number {
        return Math.floor((y - this.top) / this.tileHeight);
    }

    public placeBox(out: ShapeRecords, index: number, firstColumn: number, firstRow: number, endColumn: number, endRow: number): void {
        out.setAabb(index, this.left + firstColumn * this.tileWidth, this.top + firstRow * this.tileHeight, -HALF_DEPTH_UNITS,
            this.left + endColumn * this.tileWidth, this.top + endRow * this.tileHeight, HALF_DEPTH_UNITS);
    }

    public placeWhole(out: ShapeRecords, index: number): void {
        out.setAabb(index, this.left, this.top, -HALF_DEPTH_UNITS, this.left + this.columns * this.tileWidth, this.top + this.rows * this.tileHeight, HALF_DEPTH_UNITS + this._changes);
        out.kind[index] = SHAPE_TILES;
        out.extras[index] = this;
    }
}
