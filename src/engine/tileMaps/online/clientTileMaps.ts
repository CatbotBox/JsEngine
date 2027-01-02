import {Resource} from "../../core/resource";
import type {TileMap} from "../tileMap";
import {ClientTileMap} from "./clientTileMap";
import type {RefusedTile} from "./clientTileMap";

export class ClientTileMaps extends Resource {
    private readonly _byId = new Map<number, ClientTileMap>();
    private _refused: readonly RefusedTile[] = [];
    private _justDropped: readonly RefusedTile[] = [];

    public get refused(): readonly RefusedTile[] {
        return this._refused;
    }

    public withId(mapId: number): ClientTileMap {
        let map = this._byId.get(mapId);
        if (map === undefined) this._byId.set(mapId, map = new ClientTileMap());
        return map;
    }

    public ofMap(shown: TileMap): ClientTileMap | undefined {
        for (const map of this._byId.values()) if (map.mapOrNone === shown) return map;
        return undefined;
    }

    public showOn(mapsById: ReadonlyMap<number, TileMap>): void {
        for (const [mapId, map] of mapsById) this.withId(mapId).showOn(map);
    }

    public leaveAll(): void {
        for (const map of this._byId.values()) map.leaveMap();
        this._byId.clear();
        this._refused = this._justDropped = [];
    }

    public dropPredictedFrom(tick: number): void {
        for (const map of this._byId.values()) map.dropPredictedFrom(tick);
    }

    public answeredUpTo(tick: number): void {
        this._refused = this._justDropped.filter(({map, column, row, shown}) => map.tileIn(column, row)?.name !== shown);
        this._justDropped = [...this._byId.values()].flatMap(map => map.answeredUpTo(tick));
    }
}
