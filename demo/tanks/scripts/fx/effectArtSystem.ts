import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Lifetime, LifetimeSystem} from "@jsengine/engine/motion";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {effectSheetOf} from "../art/effectArt";
import {fineArtOf} from "../art/tanksArt";
import {FlyingPiece, TanksEffect} from "../look/lookComponents";
import {SpawnShimmerSystem} from "./spawnShimmerSystem";

const ONE_FRAME = 1;
const WHOLE = 1;
const NO_REST = 0;
const EFFECT_ROWS = {read: {effect: TanksEffect, lifetime: Lifetime}, write: {sprite: Sprite}, optional: {piece: FlyingPiece}};

export class EffectArtSystem extends System {
    private _playing = this.createEntityQuery([TanksEffect, Lifetime, Sprite]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SpawnShimmerSystem, LifetimeSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._playing);
    }

    onUpdate(): void {
        const art = fineArtOf(this.world);
        if (art === undefined) return;
        this._playing.stream(EFFECT_ROWS).consume(({effect, lifetime, sprite, piece}) => {
            if ((effectSheetOf(effect.look)?.frames ?? ONE_FRAME) === ONE_FRAME) return Unchanged;
            const restMs = piece?.restMs ?? NO_REST, progress = Math.min(WHOLE, (lifetime.durationMs - lifetime.remainingMs) / (lifetime.durationMs - restMs));
            const image = art.effect(effect.look, effect.variant, progress, effect.direction);
            if (sprite.image === image) return Unchanged;
            sprite.image = image;
            return undefined;
        });
    }
}
