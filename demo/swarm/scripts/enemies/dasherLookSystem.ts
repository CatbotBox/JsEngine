import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {Dasher, DasherPhase} from "./enemyKindComponents";
import {SwarmConfig} from "../../generated/config";
import {presentsEffects, simulationStepMs} from "../session";
import {DasherSystem} from "./dasherSystem";

const BLINK_PHASES = 2;
const DASHER_LOOK_ROWS = {write: {dasher: Dasher, sprite: Sprite}};

export class DasherLookSystem extends System {
    private _dashers = this.createEntityQuery([Dasher, Sprite]);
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
        this._stepMs = simulationStepMs(this.world);
        this._dashers.stream(DASHER_LOOK_ROWS).consume(({dasher, sprite}) => {
            const windingUp = dasher.phase === DasherPhase.WindingUp;
            const leftWindUp = !windingUp && dasher.shownPhase === DasherPhase.WindingUp;
            if (dasher.phase !== dasher.shownPhase) {
                if (windingUp) {
                    dasher.restTint = sprite.tint;
                    dasher.windUpElapsedMs = 0;
                }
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
}
