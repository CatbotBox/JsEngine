import {TileCells} from "../tileMaps/tileCells";
import type {TileMap} from "../tileMaps/tileMap";
import type {TileKind} from "../tileMaps/tileSet";
import type {CellLayer} from "./cellLayer";
import {BLOCKED, LOWEST_WALK_COST} from "./pathGround";
import type {PathGround} from "./pathGround";
import type {PathGrid} from "./pathGrid";

const NOWHERE = 0;
const NO_SIZE = 0;
const OPEN_TILES_AROUND = 16;

function openedBefore(tile: number): number {
    return (Math.floor(tile / OPEN_TILES_AROUND) - 1) * OPEN_TILES_AROUND;
}

export class TileWalkCosts extends TileCells implements CellLayer {
    public isLaidOutAnew = true;
    public highestWalkCost = LOWEST_WALK_COST;
    private _originLeft = NOWHERE;
    private _originTop = NOWHERE;
    private readonly _changedColumns: number[] = [];
    private readonly _changedRows: number[] = [];

    public get cellWidth(): number {
        return this.tileWidth;
    }

    public get cellHeight(): number {
        return this.tileHeight;
    }

    public get openLeft(): number {
        return this._originLeft + openedBefore(this.firstColumn) * this.tileWidth;
    }

    public get openTop(): number {
        return this._originTop + openedBefore(this.firstRow) * this.tileHeight;
    }

    public get openRight(): number {
        return this._originLeft - openedBefore(-this.firstColumn - this.columns) * this.tileWidth;
    }

    public get openBottom(): number {
        return this._originTop - openedBefore(-this.firstRow - this.rows) * this.tileHeight;
    }

    public override read(map: TileMap, left: number, top: number): void {
        const {tileWidth, tileHeight, _originLeft, _originTop} = this;
        this.isLaidOutAnew = false;
        this._changedColumns.length = this._changedRows.length = 0;
        this._originLeft = left;
        this._originTop = top;
        super.read(map, left, top);
        if (left !== _originLeft || top !== _originTop || tileWidth !== this.tileWidth || tileHeight !== this.tileHeight) this.isLaidOutAnew = true;
    }

    public stops(column: number, row: number): boolean {
        return this.valueIn(column, row) === BLOCKED;
    }

    public walkCostAt(x: number, y: number): number {
        const column = Math.floor((x - this.left) / this.tileWidth), row = Math.floor((y - this.top) / this.tileHeight);
        return this.hasTile(column, row) ? this.valueIn(column, row) : LOWEST_WALK_COST;
    }

    public tellChangesTo(grid: PathGrid): void {
        const {left, top, tileWidth, tileHeight} = this;
        this._changedColumns.forEach((column, k) => {
            const x = left + column * tileWidth, y = top + this._changedRows[k] * tileHeight;
            grid.groundChanged(x, y, x + tileWidth, y + tileHeight);
        });
    }

    protected override startAnew(tiles: readonly TileKind[] | undefined): void {
        super.startAnew(tiles);
        this.isLaidOutAnew = true;
        this.highestWalkCost = (tiles ?? []).reduce((highest, {walkCost}) => Math.max(highest, walkCost), LOWEST_WALK_COST);
    }

    protected override valueOf(tile: TileKind | undefined): number {
        if (tile === undefined) return LOWEST_WALK_COST;
        return tile.solid ? BLOCKED : tile.walkCost;
    }

    protected override onTileChanged(column: number, row: number): void {
        this._changedColumns.push(column);
        this._changedRows.push(row);
    }
}

export class TileGround implements PathGround {
    public readonly left: number;
    public readonly top: number;
    public readonly width: number;
    public readonly height: number;
    public readonly highestWalkCost: number;

    public constructor(public readonly solids: readonly TileWalkCosts[]) {
        const hasTiles = solids.length > 0;
        this.left = hasTiles ? Math.min(...solids.map(({openLeft}) => openLeft)) : NOWHERE;
        this.top = hasTiles ? Math.min(...solids.map(({openTop}) => openTop)) : NOWHERE;
        this.width = hasTiles ? Math.max(...solids.map(({openRight}) => openRight)) - this.left : NO_SIZE;
        this.height = hasTiles ? Math.max(...solids.map(({openBottom}) => openBottom)) - this.top : NO_SIZE;
        this.highestWalkCost = Math.max(LOWEST_WALK_COST, ...solids.map(({highestWalkCost}) => highestWalkCost));
    }

    public isStill(solids: readonly TileWalkCosts[]): boolean {
        if (solids.length !== this.solids.length || !solids.every((layer, k) => layer === this.solids[k] && !layer.isLaidOutAnew)) return false;
        const {left, top, width, height} = new TileGround(solids);
        return left === this.left && top === this.top && width === this.width && height === this.height;
    }

    public walkCostAt(x: number, y: number): number {
        let highest = LOWEST_WALK_COST;
        for (const layer of this.solids) highest = Math.max(highest, layer.walkCostAt(x, y));
        return highest;
    }
}
