import {EntityQuery, Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {CANNOT_BE_CLEARED, pieceAlong, TileMap, TileSlide} from "@jsengine/engine/tileMaps";
import type {TileKnowledge} from "@jsengine/engine/tileMaps";
import {putTile, tilesKnownTo} from "@jsengine/engine/tileMaps/online";
import {LandGround} from "./groundComponents";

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

    public clear(world: World, x: number, y: number, knowledgeOrNoneForAll: TileKnowledge | undefined): boolean {
        const ground = this.ground(), {tileSet} = ground;
        if (tileSet === undefined) return false;
        const column = Math.floor((x - ground.leftUnits) / tileSet.tileWidthUnits), row = Math.floor((y - ground.topUnits) / tileSet.tileHeightUnits), clearsTo = ground.tileIn(column, row)?.clearsTo ?? CANNOT_BE_CLEARED;
        if (knowledgeOrNoneForAll?.isKnown(pieceAlong(column), pieceAlong(row)) === false || clearsTo === CANNOT_BE_CLEARED) return false;
        putTile(world, ground, column, row, clearsTo);
        return true;
    }

    public hasRoomAt(x: number, y: number, radiusUnits: number): boolean {
        return this.slide.isFree(this.ground(), x, y, radiusUnits);
    }

    public get shown(): TileMap {
        return this.ground();
    }

    private ground(): TileMap {
        if (this._ground === undefined) throw new Error("LandTiles: the scene has no LandGround; call find first and wait until it returns true");
        return this._ground;
    }
}
