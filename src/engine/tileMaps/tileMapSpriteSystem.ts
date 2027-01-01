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

const NO_FRAME = 0;

export class TileMapSpriteSystem extends System {
    private readonly _maps = this.createEntityQuery([TileMap, LocalToWorld]);
    private _painter!: TileMapPainter;
    private _playedFrame = NO_FRAME;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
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
        this.playOncePerFrame();
        if (this._maps.hasEntity()) joinSpriteCrowd(this.world, this._painter);
        else leaveSpriteCrowd(this.world, this._painter);
    }

    private playOncePerFrame(): void {
        const {frameCount, frameDeltaTimeMs} = this.world.time;
        if (frameCount === this._playedFrame) return;
        this._playedFrame = frameCount;
        if (this.world.tryGetSystem(TileMapSystem)?.enabled !== false) this._painter.play(frameDeltaTimeMs);
    }
}

export const TILE_MAP_SYSTEMS: readonly SystemCtor<System>[] = [TileMapSystem, TileMapSpriteSystem];
