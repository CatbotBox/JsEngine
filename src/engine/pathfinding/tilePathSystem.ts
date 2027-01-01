import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import {TileMap} from "../tileMaps/tileMap";
import {TileMapSystem} from "../tileMaps/tileMapSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {PathGrid} from "./pathGrid";
import {PathTiles} from "./pathTiles";
import {TileGround, TileWalkCosts} from "./tileGround";

const MOST_PATH_CELLS = 4096 * 4096;

export class TilePathSystem extends System {
    private readonly _grids = this.createEntityQuery([PathTiles, PathGrid]);
    private readonly _maps = this.createEntityQuery([TileMap]);
    private readonly _costsOf = new WeakMap<TileMap, TileWalkCosts>();
    private _ground: TileGround | undefined;
    private _hasWarned = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, AfterPhysicsSystemGroup, TileMapSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem];
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this._grids);
    }

    onUpdate(): void {
        const layers = this.readMaps();
        if (this._ground?.isStill(layers) !== true) this._ground = new TileGround(layers);
        const ground = this._ground;
        this._grids.stream({write: {grid: PathGrid}}).consume(({grid}) => {
            if (ground.width * ground.height > MOST_PATH_CELLS * grid.cellUnits ** 2) {
                this.refuse(grid);
                return;
            }
            if (grid.ground !== ground) grid.layOn(ground);
            else for (const layer of layers) layer.tellChangesTo(grid);
            grid.startStep();
        });
    }

    private refuse(grid: PathGrid): void {
        grid.leaveGround();
        if (!this._hasWarned) console.warn(`PathGrid: the tile maps reach over more than ${MOST_PATH_CELLS} cells, so nothing finds a way on them; use larger cellUnits or keep the tiles closer together`);
        this._hasWarned = true;
    }

    private readMaps(): TileWalkCosts[] {
        const layers: TileWalkCosts[] = [];
        this._maps.stream({read: {map: TileMap}}).consumeSpans(({start, end, stores}) => {
            for (let index = start; index < end; index++) {
                const map = stores.map!.get(index) as TileMap;
                if (map.tileSet === undefined || map.extent.columns === 0) continue;
                let costs = this._costsOf.get(map);
                if (costs === undefined) this._costsOf.set(map, costs = new TileWalkCosts());
                costs.read(map, map.leftUnits, map.topUnits);
                layers.push(costs);
            }
        });
        return layers;
    }
}

export const TILE_PATH_SYSTEMS: readonly SystemCtor<System>[] = [TilePathSystem];
