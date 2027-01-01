import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND, Vec} from "@jsengine/engine/math";
import {ActionInput, InterpolatedGhost} from "@jsengine/engine/network";
import type {ReadonlyActionInput} from "@jsengine/engine/network";
import {particlesOf} from "@jsengine/engine/particles";
import {activeRenderBackend} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {SwarmConfig} from "../../generated/resources";
import type {EffectsConfig} from "../../generated/resources";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {HIDDEN_OPACITY} from "../componentConventions";
import {ShipEventEffectsSystem} from "../fx/shipEventEffectsSystem";
import {isAiming, shipAimInto} from "../player/shipAim";
import {Ship, ShipCommand} from "../player/shipComponents";
import {ShipLookSystem} from "../player/shipLookSystem";
import {simulationStepMs} from "../session";
import {TurningArt} from "./turningArt";

const LEVEL_POSE = 0;
const LEFT_BANK_POSE = 1;
const RIGHT_BANK_POSE = 2;
const SHIP_PLANE_Z = 0;
const SHIP_ROWS = {
    read: {ship: Ship, position: LocalPosition, sprite: Sprite}, write: {art: TurningArt}, optional: {input: ActionInput, command: ShipCommand, ghost: InterpolatedGhost},
};

export class ShipArtSystem extends System {
    private _ships = this.createEntityQuery([Ship, TurningArt, LocalPosition, Sprite]);
    private _actions!: ProjectInputActions;
    private readonly _aim = {right: 0, down: 0};

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipLookSystem, ShipEventEffectsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._ships);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const effects = this.world.resources.get(SwarmConfig).effects, backend = activeRenderBackend(this.world), stepMs = simulationStepMs(this.world);
        if (backend === undefined || backend === "cells" || stepMs <= 0) return;
        this._ships.stream(SHIP_ROWS).consume(({ship, position, sprite, art, input, command, ghost}) => {
            const right = art.placed ? (position.x - art.lastX) * MS_PER_SECOND / stepMs : 0, down = art.placed ? (position.y - art.lastY) * MS_PER_SECOND / stepMs : 0;
            const speed = Math.hypot(right, down), moving = speed > effects.minThrustUnitsPerSecond;
            const aiming = ghost === undefined && input !== undefined && command !== undefined && this.isAimingWith(input, command, ship);
            if (aiming) art.targetRad = Math.atan2(this._aim.down, this._aim.right);
            else if (moving) art.targetRad = Math.atan2(down, right);
            art.pose = moving ? this.bankOf(art.headingRad, right / speed, down / speed, effects.minBankFraction) : LEVEL_POSE;
            art.elapsedMs += stepMs;
            if (moving && sprite.opacity > HIDDEN_OPACITY) this.thrust(effects, art, position, right / speed, down / speed);
        });
    }

    private isAimingWith(input: ReadonlyActionInput, command: Readonly<ShipCommand>, ship: Readonly<Ship>): boolean {
        return isAiming(shipAimInto(this._aim, input, this._actions, command, ship));
    }

    private bankOf(headingRad: number, right: number, down: number, minBankFraction: number): number {
        const sideways = down * Math.cos(headingRad) - right * Math.sin(headingRad);
        if (Math.abs(sideways) < minBankFraction) return LEVEL_POSE;
        return sideways < 0 ? LEFT_BANK_POSE : RIGHT_BANK_POSE;
    }

    private thrust(effects: EffectsConfig, art: TurningArt, position: Readonly<Pick<LocalPosition, "x" | "y">>, right: number, down: number): void {
        if (art.elapsedMs < effects.thrustIntervalMs) return;
        art.elapsedMs = 0;
        particlesOf(this.world).burst(effects.thrust, position.x, position.y, SHIP_PLANE_Z, {color: art.debrisTint, direction: Vec.alloc3(-right, -down)});
    }
}
