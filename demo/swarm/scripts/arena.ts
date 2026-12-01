import {BeforeTranslationSystemGroup, Resource, System} from "@jsengine/engine/core";
import {Camera, ScreenSize, WorldViewRect, worldViewRectInto} from "@jsengine/engine/rendering";
import {LocalToWorld} from "@jsengine/engine/translation";
import {HALF, Vec} from "@jsengine/engine/math";
import {ARENA_PRIORITY} from "./frameOrder";
import {SwarmConfig} from "./config";
import {isNetworked} from "./session";

const ORIGIN = 0;

export class SwarmArena extends Resource {
    public readonly view = new WorldViewRect();
    public halfWidthUnits = 0;
    public halfHeightUnits = 0;
}

export function fullExtentOf(halfExtent: number): number {
    return halfExtent / HALF;
}

export class SwarmArenaSystem extends System {
    private _cameraQuery = this.createEntityQuery([Camera, ScreenSize, LocalToWorld]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return ARENA_PRIORITY;
    }

    protected onCreate(): void {
        this.world.resources.getOrCreate(SwarmArena);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const arena = this.world.resources.get(SwarmArena);
        const config = this.world.resources.get(SwarmConfig);
        const fallback = config.arena;
        const camera = this._cameraQuery.tryGetSingleton({screenSize: ScreenSize, localToWorld: LocalToWorld});
        const screenWidth = camera !== undefined && camera.screenSize.x > 0 ? camera.screenSize.x : fallback.fallbackScreenColumns;
        const screenHeight = camera !== undefined && camera.screenSize.y > 0 ? camera.screenSize.y : fallback.fallbackScreenRows;
        const position = camera?.localToWorld.position;
        const cameraX = position === undefined ? ORIGIN : Vec.x(position);
        const cameraY = position === undefined ? ORIGIN : Vec.y(position);
        const view = worldViewRectInto(arena.view, cameraX, cameraY, screenWidth, screenHeight);
        const shared = isNetworked(this.world);
        arena.halfWidthUnits = (shared ? config.coop.arenaWidthUnits : view.widthUnits) * HALF;
        arena.halfHeightUnits = (shared ? config.coop.arenaHeightUnits : view.heightUnits) * HALF;
    }
}
