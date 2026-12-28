import {BeforeTranslationSystemGroup, Resource, System} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {Camera, DevicePixelRatio, ONE_DEVICE_PIXEL_PER_CSS_PIXEL, ScreenSize, WorldViewRect, worldViewRectInto} from "@jsengine/engine/rendering";
import {LocalToWorld} from "@jsengine/engine/translation";
import {HALF, Vec} from "@jsengine/engine/math";
import {SwarmConfig} from "../../generated/config";
import type {ArenaConfig, BossStats, SmallScreenConfig} from "../../generated/config";
import {isNetworked} from "../session";

const ORIGIN = 0;
export const FULL_ARENA_SCALE = 1;
const NO_TARGET = 0;
const MIN_PIXELS_PER_UNIT = 1;
const NO_PIXELS = 0;
const NO_ENEMIES = 0;
const ONE_ENEMY = 1;

export class SwarmArena extends Resource {
    public readonly view = new WorldViewRect();
    public viewIsOnScreen = false;
    public halfWidthUnits = 0;
    public halfHeightUnits = 0;
    public targetWidthUnits = NO_TARGET;
    public targetHeightUnits = NO_TARGET;
    public lengthFraction = FULL_ARENA_SCALE;
    public enemyCountScale = FULL_ARENA_SCALE;
    public escortScale = FULL_ARENA_SCALE;
    public patternScale = FULL_ARENA_SCALE;
    public patternTimeScale = FULL_ARENA_SCALE;
    public uiScaleMultiplier = FULL_ARENA_SCALE;
    public swayXUnits = 0;
    public swayYUnits = 0;
    public shownSector = 0;
    public incomingSector = 0;
    public incomingSectorOpacity = 0;
}

export function fullExtentOf(halfExtent: number): number {
    return halfExtent / HALF;
}

export function scaledEnemyCount(count: number, scale: number): number {
    const unscaled = Math.round(count);
    return unscaled <= NO_ENEMIES ? unscaled : Math.max(ONE_ENEMY, Math.round(count * scale));
}

function pixelsPerUnitShowing(widthUnits: number, heightUnits: number, widthPx: number, heightPx: number): number {
    return Math.max(MIN_PIXELS_PER_UNIT, Math.floor(Math.min(widthPx / widthUnits, heightPx / heightUnits)));
}

export function pixelsPerUnitFittingArena(arena: SwarmArena, smallScreen: SmallScreenConfig, zoomable: boolean, widthPx: number, heightPx: number, devicePixelRatio: number = ONE_DEVICE_PIXEL_PER_CSS_PIXEL): number | undefined {
    if (arena.targetWidthUnits <= NO_TARGET || arena.targetHeightUnits <= NO_TARGET || widthPx <= NO_PIXELS || heightPx <= NO_PIXELS) return undefined;
    const fitted = pixelsPerUnitShowing(arena.targetWidthUnits, arena.targetHeightUnits, widthPx, heightPx);
    const comfortablePixelsPerUnit = Math.ceil(smallScreen.belowPixelsPerUnit * devicePixelRatio);
    const small = fitted < comfortablePixelsPerUnit;
    arena.uiScaleMultiplier = small ? smallScreen.uiScaleMultiplier : FULL_ARENA_SCALE;
    if (!small || !zoomable) return fitted;
    const fraction = smallScreen.minArenaFraction;
    const zoomed = pixelsPerUnitShowing(arena.targetWidthUnits * fraction, arena.targetHeightUnits * fraction, widthPx, heightPx);
    return Math.max(fitted, Math.min(zoomed, comfortablePixelsPerUnit));
}

export function fittedPixelsPerUnit(world: World, widthPx: number, heightPx: number): number | undefined {
    const smallScreen = world.resources.get(SwarmConfig).arena.smallScreen;
    const devicePixelRatio = world.resources.tryGet(DevicePixelRatio)?.ratio;
    return pixelsPerUnitFittingArena(world.resources.get(SwarmArena), smallScreen, !isNetworked(world), widthPx, heightPx, devicePixelRatio);
}

export function swarmUiScaleOf(world: World): number {
    const multiplier = world.resources.tryGet(SwarmArena)?.uiScaleMultiplier ?? FULL_ARENA_SCALE;
    return world.resources.get(SwarmConfig).uiScale * multiplier;
}

function scaleToArea(arena: SwarmArena, config: ArenaConfig, widthUnits: number, heightUnits: number): void {
    const scaling = config.scaling;
    const areaFraction = Math.max(scaling.minAreaFraction, widthUnits * heightUnits / (config.widthUnits * config.heightUnits));
    const lengthFraction = Math.sqrt(areaFraction);
    arena.lengthFraction = lengthFraction;
    arena.enemyCountScale = areaFraction ** scaling.enemyCountExponent;
    arena.escortScale = areaFraction ** scaling.escortExponent;
    arena.patternScale = lengthFraction ** scaling.patternExponent;
    arena.patternTimeScale = lengthFraction ** -scaling.patternTimeExponent;
}

export function bossHitPointsScaleOf(arena: SwarmArena, stats: BossStats): number {
    return arena.lengthFraction ** stats.arenaHitPointsExponent;
}

export class SwarmArenaSystem extends System {
    private _cameraQuery = this.createEntityQuery([Camera, ScreenSize, LocalToWorld]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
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
        const sizedWidth = camera !== undefined && camera.screenSize.x > 0, sizedHeight = camera !== undefined && camera.screenSize.y > 0;
        const screenWidth = sizedWidth ? camera.screenSize.x : fallback.fallbackScreenColumns;
        const screenHeight = sizedHeight ? camera.screenSize.y : fallback.fallbackScreenRows;
        arena.viewIsOnScreen = sizedWidth && sizedHeight;
        const position = camera?.localToWorld.position;
        const cameraX = position === undefined ? ORIGIN : Vec.x(position);
        const cameraY = position === undefined ? ORIGIN : Vec.y(position);
        const view = worldViewRectInto(arena.view, cameraX, cameraY, screenWidth, screenHeight);
        const shared = isNetworked(this.world);
        arena.targetWidthUnits = shared ? config.coop.arenaWidthUnits : config.arena.widthUnits;
        arena.targetHeightUnits = shared ? config.coop.arenaHeightUnits : config.arena.heightUnits;
        const width = shared ? arena.targetWidthUnits : Math.min(view.widthUnits, arena.targetWidthUnits);
        const height = shared ? arena.targetHeightUnits : Math.min(view.heightUnits, arena.targetHeightUnits);
        arena.halfWidthUnits = width * HALF;
        arena.halfHeightUnits = height * HALF;
        const pressureWidth = shared ? config.arena.widthUnits : width, pressureHeight = shared ? config.arena.heightUnits : height;
        scaleToArea(arena, config.arena, pressureWidth, pressureHeight);
    }
}
