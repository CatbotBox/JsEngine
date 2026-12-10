import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {TanksConfig} from "../../generated/config";
import type {ShimmerConfig} from "../../generated/config";
import {effectStepMs} from "./effectClock";
import {RingImages, SpawnRing} from "./spawnShimmer";
import {TankEventsSystem} from "./tankEventsSystem";

const NO_TIME = 0;
const WHOLE = 1;
const RING_ROWS = {write: {ring: SpawnRing, sprite: Sprite}};

export class SpawnShimmerSystem extends System {
    private _rings = this.createEntityQuery([SpawnRing, Sprite]);
    private _images!: RingImages;
    private _config!: ShimmerConfig;
    private _stepMs = NO_TIME;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TankEventsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._rings);
        this._images = this.world.resources.getOrCreate(RingImages);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(TanksConfig).effects.spawnShimmer;
        this._stepMs = effectStepMs(this.world);
        this._rings.stream(RING_ROWS).consume(({ring, sprite}) => {
            ring.elapsedMs += this._stepMs;
            const progress = Math.min(WHOLE, ring.elapsedMs / ring.durationMs), config = this._config;
            sprite.image = this._images.ofRadius(Math.round(config.startRadiusPixels + (config.endRadiusPixels - config.startRadiusPixels) * progress));
            sprite.opacity = config.opacity * (WHOLE - progress);
        });
    }
}
