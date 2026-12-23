import {Component, Resource} from "@jsengine/engine/core";
import type {EntityCommandBuffer, World} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {Lifetime} from "@jsengine/engine/motion";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import type {ShimmerConfig} from "../../generated/config";
import {fineArtOf} from "../art/tanksArt";
import {TANKS_CATEGORY} from "../components";
import {TANKS_CONFIG_FILE} from "../session";
import {PixelCanvas} from "../look/pixelCanvas";

const SHIMMER_PREFAB_FIELD = "TanksConfig.effects.spawnShimmer.prefab";
const NO_TIME = 0;
const DIAMETER_PER_RADIUS = 2;
const CENTRE_PIXEL = 1;
const PIXEL_CENTRE_UNITS = 0.5;
const RING_HALF_WIDTH_PIXELS = 0.5;

function ringImage(radiusPixels: number): SpriteImage {
    const size = radiusPixels * DIAMETER_PER_RADIUS + CENTRE_PIXEL, canvas = new PixelCanvas(size, size), centre = size / DIAMETER_PER_RADIUS;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const distance = Math.hypot(x + PIXEL_CENTRE_UNITS - centre, y + PIXEL_CENTRE_UNITS - centre);
            if (Math.abs(distance - radiusPixels) <= RING_HALF_WIDTH_PIXELS) canvas.paint(x, y, WHITE_RGB);
        }
    }
    return canvas.toImage();
}

export class SpawnRing extends Component {
    public static readonly category = TANKS_CATEGORY;

    public elapsedMs = NO_TIME;
    public durationMs = NO_TIME;
}

export class RingImages extends Resource {
    private readonly _byRadius: SpriteImage[] = [];

    public ofRadius(radiusPixels: number): SpriteImage {
        let image = this._byRadius[radiusPixels];
        if (image === undefined) {
            image = ringImage(radiusPixels);
            this._byRadius[radiusPixels] = image;
        }
        return image;
    }
}

export function shimmerRingOf(world: World, radiusUnits: number): SpriteImage {
    return fineArtOf(world)?.spawnRing(radiusUnits) ?? world.resources.getOrCreate(RingImages).ofRadius(Math.round(radiusUnits));
}

export function spawnShimmer(world: World, buffer: EntityCommandBuffer, config: ShimmerConfig, x: number, y: number, rgb: number): void {
    if (config.durationMs <= NO_TIME) return;
    const spawned = world.resources.get(PrefabSpawner).spawn(buffer, requirePrefab(config.prefab, SHIMMER_PREFAB_FIELD, TANKS_CONFIG_FILE));
    const position = spawned.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
    const sprite = spawned.rootComponent(Sprite);
    sprite.tint = rgb;
    sprite.opacity = config.opacity;
    sprite.image = shimmerRingOf(world, config.startRadiusPixels);
    spawned.rootComponent(SpawnRing).durationMs = config.durationMs;
    const lifetime = spawned.rootComponent(Lifetime);
    lifetime.durationMs = lifetime.remainingMs = config.durationMs;
}
