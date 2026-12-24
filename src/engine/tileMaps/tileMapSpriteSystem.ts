import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {joinSpriteCrowd, leaveSpriteCrowd} from "../rendering/2d/spriteCrowdSources";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {WorldSpaceRenderBoundsComputeSystem} from "../rendering/worldSpaceRenderBoundsComputeSystem";
import {LocalToWorld} from "../translation/localToWorld";
import {TileMap} from "./tileMap";
import {TileMapPainter} from "./tileMapPainter";
import {TileMapSystem} from "./tileMapSystem";

export class TileMapSpriteSystem extends System {
    private readonly _maps = this.createEntityQuery([TileMap, LocalToWorld]);
    private _painter!: TileMapPainter;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [WorldSpaceRenderBoundsComputeSystem];
    }

    protected override onCreate(): void {
        this._painter = new TileMapPainter(this.world, this._maps);
    }

    protected override onDestroy(): void {
        leaveSpriteCrowd(this.world, this._painter);
    }

    onUpdate(): void {
        this._painter.play(this.world.time.frameDeltaTimeMs);
        if (this._maps.hasEntity()) joinSpriteCrowd(this.world, this._painter);
        else leaveSpriteCrowd(this.world, this._painter);
    }
}

export const TILE_MAP_SYSTEMS: readonly SystemCtor<System>[] = [TileMapSystem, TileMapSpriteSystem];
