import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {ArenaBlocks} from "../arenaBlocks";
import {Decal, Decals} from "./decals";
import {effectStepMs} from "./effectClock";
import {ShellEventsSystem} from "./shellEventsSystem";
import {TankEventsSystem} from "./tankEventsSystem";
import {TankJuiceSystem} from "./tankJuiceSystem";

const NO_FADE = 0;
const FADED = 0;
const WHOLE = 1;
const NO_LAYOUT = Number.NaN;
const DECAL_ROWS = {write: {decal: Decal, position: LocalPosition, sprite: Sprite}};

export class DecalSystem extends System {
    private _decals = this.createEntityQuery([Decal, LocalPosition, Sprite]);
    private _pools!: Decals;
    private _arena!: ArenaBlocks;
    private _stepMs = NO_FADE;
    private _layoutKey = NO_LAYOUT;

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
        this._pools = this.world.resources.getOrCreate(Decals);
        this._arena = this.world.resources.getOrCreate(ArenaBlocks);
    }

    onUpdate(): void {
        this._stepMs = effectStepMs(this.world);
        const layoutKey = this._arena.layoutKey(), arenaChanged = layoutKey !== this._layoutKey;
        this._layoutKey = layoutKey;
        this._decals.stream(DECAL_ROWS, {includeEntity: true}).consume(({entity, decal, position, sprite}) => {
            const pool = this._pools.of(decal.kind), slot = decal.slot;
            if (!pool.owns(entity, slot)) {
                if (!pool.takeBack(entity, decal, position, sprite)) commandBufferOf(this.world).destroyEntity(entity);
                return Unchanged;
            }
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
            if (arenaChanged) {
                sprite.opacity = FADED;
                return undefined;
            }
            if (decal.fadeMs <= NO_FADE || sprite.opacity === FADED) return Unchanged;
            decal.ageMs += this._stepMs;
            sprite.opacity = decal.opacity * Math.max(FADED, WHOLE - decal.ageMs / decal.fadeMs);
            return undefined;
        });
    }
}
