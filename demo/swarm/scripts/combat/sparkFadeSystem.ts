import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {Lifetime} from "@jsengine/engine/motion";
import {Spark} from "./combatComponents";
import {HIDDEN_OPACITY} from "../componentConventions";

export class SparkFadeSystem extends System {
    private _fading = this.createEntityQuery([Spark, Lifetime, Sprite]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._fading);
    }

    onUpdate(): void {
        this._fading.stream({read: {lifetime: Lifetime}, write: {sprite: Sprite}}).consume(({lifetime, sprite}) => {
            sprite.opacity = Math.max(HIDDEN_OPACITY, lifetime.remainingMs / lifetime.durationMs);
        });
    }
}
