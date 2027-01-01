import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import type {Color} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {Enemy} from "./enemyComponents";
import {Dasher, DasherPhase} from "./enemyKindComponents";
import {SwarmConfig} from "../../generated/resources";
import {HitFlashes} from "../fx/hitFlashes";
import {presentsEffects, simulationStepMs} from "../session";
import {DasherSystem} from "./dasherSystem";

const BLINK_PHASES = 2;
const DASHER_LOOK_ROWS = {read: {enemy: Enemy}, write: {dasher: Dasher, sprite: Sprite}};

export class DasherLookSystem extends System {
    private _dashers = this.createEntityQuery([Dasher, Enemy, Sprite]);
    private _flashes: HitFlashes | undefined;
    private _stepMs = 0;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [DasherSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._dashers);
    }

    onUpdate(): void {
        if (!presentsEffects(this.world)) return;
        this._flashes = this.world.resources.tryGet(HitFlashes);
        this._stepMs = simulationStepMs(this.world);
        this._dashers.stream(DASHER_LOOK_ROWS).consume(({dasher, enemy, sprite}) => {
            const windingUp = dasher.phase === DasherPhase.WindingUp;
            const leftWindUp = !windingUp && dasher.shownPhase === DasherPhase.WindingUp;
            if (windingUp || leftWindUp) dasher.restTint = this.restTintOf(dasher, sprite, enemy.woundedTint);
            if (dasher.phase !== dasher.shownPhase) {
                if (windingUp) dasher.windUpElapsedMs = 0;
                if (leftWindUp) sprite.tint = dasher.restTint;
                dasher.shownPhase = dasher.phase;
            }
            if (!windingUp) return leftWindUp ? undefined : Unchanged;
            dasher.windUpElapsedMs += this._stepMs;
            const flashOn = Math.floor(dasher.windUpElapsedMs / dasher.flashIntervalMs) % BLINK_PHASES === 0;
            const tint = flashOn ? dasher.windUpTint : dasher.restTint;
            if (sprite.tint !== tint) sprite.tint = tint;
            return undefined;
        });
    }

    private restTintOf(dasher: Dasher, sprite: Sprite, woundedTint: Color): Color {
        if (this._flashes?.isFlashImage(sprite.image) === true) return woundedTint;
        const blinking = dasher.shownPhase === DasherPhase.WindingUp && sprite.tint === dasher.windUpTint;
        return blinking ? dasher.restTint : sprite.tint;
    }
}
