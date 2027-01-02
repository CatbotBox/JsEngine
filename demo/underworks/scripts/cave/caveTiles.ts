import {EntityQuery, Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {TileMap, TileSlide} from "@jsengine/engine/tileMaps";
import {CaveGround} from "./caveComponents";

export class CaveTiles extends Resource {
    public readonly slide = new TileSlide();
    private _grounds: EntityQuery<[typeof CaveGround, typeof TileMap]> | undefined;
    private _ground: TileMap | undefined;

    public find(world: World): boolean {
        this._grounds ??= new EntityQuery(world, [CaveGround, TileMap]);
        this._ground = this._grounds.tryGetSingleton({map: TileMap})?.map as TileMap | undefined;
        return this._ground !== undefined;
    }

    public walk(x: number, y: number, alongX: number, alongY: number, radiusUnits: number): TileSlide {
        return this.slide.move(this.ground(), x, y, alongX, alongY, radiusUnits);
    }

    public hasRoomAt(x: number, y: number, radiusUnits: number): boolean {
        return this.slide.isFree(this.ground(), x, y, radiusUnits);
    }

    private ground(): TileMap {
        if (this._ground === undefined) throw new Error("CaveTiles: the scene has no CaveGround; call find first and wait until it returns true");
        return this._ground;
    }
}
