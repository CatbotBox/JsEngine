import {Component} from "../../core/component";
import type {Int} from "../../scene/fieldTypeAliases";
import {TileMap} from "../tileMap";

export const DEFAULT_TILE_MAP_ID = 0;
export const DEFAULT_TILE_RADIUS_UNITS = 64;
export const DEFAULT_TILE_BYTES_PER_SNAPSHOT = 2000;

export class NetworkTileMap extends Component {
    static override readonly requires = [TileMap];

    public mapId: Int = DEFAULT_TILE_MAP_ID;
    public radiusUnits = DEFAULT_TILE_RADIUS_UNITS;
    public bytesPerSnapshot: Int = DEFAULT_TILE_BYTES_PER_SNAPSHOT;
}
