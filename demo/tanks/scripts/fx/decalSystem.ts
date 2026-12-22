import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Decal, Decals} from "./decals";
import {effectStepMs} from "./effectClock";
import {ShellEventsSystem} from "./shellEventsSystem";
import {TankEventsSystem} from "./tankEventsSystem";
import {TankJuiceSystem} from "./tankJuiceSystem";

const NO_FADE = 0;
const FADED = 0;
const WHOLE = 1;
const DECAL_ROWS = {write: {decal: Decal, position: LocalPosition, sprite: Sprite}};

export class DecalSystem extends System {
    private _decals = this.createEntityQuery([Decal, LocalPosition, Sprite]);
    private _pools!: Decals;
    private _stepMs = NO_FADE;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TankJuiceSystem, ShellEventsSystem, TankEventsSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._decals);
        this._pools = this.world.resources.getOrCreate(Decals);
    }

    onUpdate(): void {
        this._stepMs = effectStepMs(this.world);
        this._decals.stream(DECAL_ROWS).consume(({decal, position, sprite}) => {
            const pool = this._pools.of(decal.kind), slot = decal.slot;
            if (decal.placement !== pool.placements[slot]) {
                decal.placement = pool.placements[slot];
                decal.ageMs = NO_FADE;
                decal.fadeMs = pool.fadesMs[slot];
                decal.opacity = pool.opacities[slot];
                position.x = pool.xs[slot];
                position.y = pool.ys[slot];
                if (pool.images[slot] !== undefined) sprite.image = pool.images[slot];
                sprite.tint = pool.rgbs[slot];
                sprite.opacity = decal.opacity;
                return undefined;
            }
            if (decal.fadeMs <= NO_FADE || sprite.opacity === FADED) return Unchanged;
            decal.ageMs += this._stepMs;
            sprite.opacity = decal.opacity * Math.max(FADED, WHOLE - decal.ageMs / decal.fadeMs);
            return undefined;
        });
    }
}
