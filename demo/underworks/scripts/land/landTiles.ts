import {EntityQuery, Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {CANNOT_BE_CLEARED, pieceAlong, TileMap, TileSlide} from "@jsengine/engine/tileMaps";
import type {TileKnowledge} from "@jsengine/engine/tileMaps";
import {putTile, tilesKnownTo} from "@jsengine/engine/tileMaps/online";
import {LandGround} from "./groundComponents";

const NO_RADIUS = 0;

export class LandTiles extends Resource {
    public readonly slide = new TileSlide();
    private _grounds: EntityQuery<[typeof LandGround, typeof TileMap]> | undefined;
    private _ground: TileMap | undefined;

    public find(world: World): boolean {
        this._grounds ??= new EntityQuery(world, [LandGround, TileMap]);
        this._ground = this._grounds.tryGetSingleton({map: TileMap})?.map as TileMap | undefined;
        return this._ground !== undefined;
    }

    public isMissing(world: World): boolean {
        return this.find(world) && this.isEmpty;
    }

    public get isEmpty(): boolean {
        return this.ground().pieceCount === 0;
    }

    public knownTo(world: World, connectionId: number): TileKnowledge | undefined {
        return tilesKnownTo(world, this.ground(), connectionId);
    }

    public walk(x: number, y: number, alongX: number, alongY: number, radiusUnits: number, knowledgeOrNoneForAll: TileKnowledge | undefined): TileSlide {
        return this.slide.move(this.ground(), x, y, alongX, alongY, radiusUnits, knowledgeOrNoneForAll);
    }

    public canClear(x: number, y: number): boolean {
        const ground = this.ground(), {tileSet} = ground;
        if (tileSet === undefined) return false;
        const column = Math.floor((x - ground.leftUnits) / tileSet.tileWidthUnits), row = Math.floor((y - ground.topUnits) / tileSet.tileHeightUnits);
        return (ground.tileIn(column, row)?.clearsTo ?? CANNOT_BE_CLEARED) !== CANNOT_BE_CLEARED;
    }

    public clear(world: World, x: number, y: number, knowledgeOrNoneForAll: TileKnowledge | undefined): boolean {
        const ground = this.ground(), {tileSet} = ground;
        if (tileSet === undefined) return false;
        const column = Math.floor((x - ground.leftUnits) / tileSet.tileWidthUnits), row = Math.floor((y - ground.topUnits) / tileSet.tileHeightUnits), clearsTo = ground.tileIn(column, row)?.clearsTo ?? CANNOT_BE_CLEARED;
        if (knowledgeOrNoneForAll?.isKnown(pieceAlong(column), pieceAlong(row)) === false || clearsTo === CANNOT_BE_CLEARED) return false;
        putTile(world, ground, column, row, clearsTo);
        return true;
    }

    public pave(world: World, left: number, top: number, width: number, height: number, tile: string): void {
        const ground = this.ground(), {tileSet} = ground;
        if (tileSet === undefined) return;
        const {tileWidthUnits, tileHeightUnits} = tileSet, firstColumn = Math.round((left - ground.leftUnits) / tileWidthUnits), firstRow = Math.round((top - ground.topUnits) / tileHeightUnits);
        for (let row = 0; row < Math.round(height / tileHeightUnits); row++) for (let column = 0; column < Math.round(width / tileWidthUnits); column++) putTile(world, ground, firstColumn + column, firstRow + row, tile);
    }

    public hasRoomAt(x: number, y: number, radiusUnits: number): boolean {
        return this.slide.isFree(this.ground(), x, y, radiusUnits);
    }

    public hasRoomAtRounded(x: number, y: number, radiusUnits: number, roundingStepUnits: number): boolean {
        return this.hasRoomAt(x, y, Math.max(NO_RADIUS, radiusUnits - roundingStepUnits));
    }

    public get shown(): TileMap {
        return this.ground();
    }

    private ground(): TileMap {
        if (this._ground === undefined) throw new Error("LandTiles: the scene has no LandGround; call find first and wait until it returns true");
        return this._ground;
    }
}
