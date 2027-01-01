import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {HIDDEN_OPACITY} from "../componentConventions";
import {Ship} from "./shipComponents";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import {isPlayPhase} from "../session";
import {TurningArt} from "../looks/turningArt";
import {isShipModel} from "../flow/runOptions";

const BLINK_PHASES = 2;
const VISIBLE_OPACITY = 1;
const LOOK_ROWS = {read: {ship: Ship}, write: {sprite: Sprite}};
const MODEL_ROWS = {write: {ship: Ship, sprite: Sprite}, optional: {art: TurningArt}};

export class ShipLookSystem extends System {
    private _ships = this.createEntityQuery([Ship, Sprite]);
    private _playing = false;
    private _blinkIntervalMs = 0;
    private _config!: SwarmConfig;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._ships);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(SwarmConfig);
        this._playing = isPlayPhase(this.world.resources.get(SwarmState).phase);
        this._blinkIntervalMs = this._config.ship.blinkIntervalMs;
        this._ships.stream(MODEL_ROWS).consume(({ship, sprite, art}) => {
            if (ship.shownModel === ship.model || !isShipModel(this._config, ship.model)) return Unchanged;
            ship.shownModel = ship.model;
            const image = this._config.shipModels[ship.model].sprite;
            if (image !== undefined) sprite.image = image;
            if (art !== undefined) Object.assign(art, {animation: this._config.shipModels[ship.model].art, debrisTint: this._config.shipModels[ship.model].thrustTint});
            return undefined;
        });
        this._ships.stream(LOOK_ROWS).consume(({ship, sprite}) => {
            sprite.opacity = this.opacityOf(ship.invulnerableRemainingMs);
        });
    }

    private opacityOf(invulnerableRemainingMs: number): number {
        if (!this._playing) return HIDDEN_OPACITY;
        if (invulnerableRemainingMs <= 0) return VISIBLE_OPACITY;
        return Math.floor(invulnerableRemainingMs / this._blinkIntervalMs) % BLINK_PHASES === 0 ? VISIBLE_OPACITY : HIDDEN_OPACITY;
    }
}
