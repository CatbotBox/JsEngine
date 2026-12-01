import {TweenSpriteTint} from "@jsengine/engine/animation";
import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {actionStepWithoutKeyDown, Input} from "@jsengine/engine/input";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import {Vec} from "@jsengine/engine/math";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {randomRgb} from "./color";
import {Player} from "./components";
import {Demo2dConfig} from "./config";
import {randomOf} from "./random";
import {commandBufferOf, INCLUDING_DISABLED} from "./worldAccess";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const CONFIG_FILE = "assets/config.asset.json";
const PIXEL_BURST_PRIORITY = -10;
const HALF = 0.5;
const NO_OFFSET = 0;

function requirePixelPrefab(config: Demo2dConfig): PrefabAsset {
    if (config.pixelPrefab === undefined) throw new Error(`Demo2dConfig.pixelPrefab names no prefab: set it in ${CONFIG_FILE}`);
    return config.pixelPrefab;
}

export class Demo2dPixelBurstSystem extends System {
    private _playerTransforms = this.createEntityQuery([Player, LocalToWorld]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return PIXEL_BURST_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo2dConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        for (const event of input.events) {
            if (event.type === "keyDown" && input.isActionEvent(event, this._actions.spawnPixels)) this.spawnFadingPixels();
        }
        if (actionStepWithoutKeyDown(this.world, this._actions.spawnPixels)) this.spawnFadingPixels();
    }

    private spawnFadingPixels(): void {
        const config = this.world.resources.get(Demo2dConfig);
        const random = randomOf(this.world);
        const spawner = this.world.resources.get(PrefabSpawner);
        const prefab = requirePixelPrefab(config);
        const buffer = commandBufferOf(this.world);
        const origin = this._playerTransforms.tryGetSingleton({transform: LocalToWorld}, INCLUDING_DISABLED)?.transform.position;
        const originX = origin === undefined ? NO_OFFSET : Vec.x(origin);
        const originY = origin === undefined ? NO_OFFSET : Vec.y(origin);
        for (let i = 0; i < config.pixelsPerSpawn; i++) {
            const x = (random.next() - HALF) * config.spawnAreaXUnits;
            const y = (random.next() - HALF) * config.spawnAreaYUnits;
            const z = random.next();
            const fadeDurationMs = random.next() * config.fadeJitterMs + config.fadeMinMs;
            const rgb = randomRgb(random);
            const pixel = spawner.spawn(buffer, prefab);
            const position = pixel.rootComponent(LocalPosition);
            position.x = x + originX;
            position.y = y + originY;
            position.z = z;
            pixel.rootComponent(TweenSpriteTint).durationMs = fadeDurationMs;
            pixel.rootComponent(Sprite).tint = rgb;
        }
    }
}
