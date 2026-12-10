import type {System, SystemCtor, World} from "@jsengine/engine/core";
import {TweenSpriteOpacitySystem, TweenSpriteTintSystem} from "@jsengine/engine/animation";
import {LifetimeSystem, MotionSystem} from "@jsengine/engine/motion";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {PhysicsSystemGroup} from "@jsengine/engine/physics";
import {TankBotSystem} from "../bots/tankBotSystem";
import {PlayerTankSystem} from "../playerTankSystem";
import {RoundSystem} from "../roundSystem";
import {ShellHitSystem} from "../shellHitSystem";
import {PickupSystem} from "../powerUps/pickupSystem";
import {SurvivalWaveSystem} from "../survival/survivalWaveSystem";

export const FreezeLevel = {
    None: 0,
    Gameplay: 1,
    Everything: 2,
} as const;

export type FreezeLevel = typeof FreezeLevel[keyof typeof FreezeLevel];

function gameplaySystems(): readonly SystemCtor<System>[] {
    return [PredictedSimulationGroup, TankBotSystem, PlayerTankSystem, SurvivalWaveSystem, RoundSystem, ShellHitSystem, PickupSystem];
}

function motionSystems(): readonly SystemCtor<System>[] {
    return [MotionSystem, LifetimeSystem, TweenSpriteTintSystem, TweenSpriteOpacitySystem, PhysicsSystemGroup];
}

export class SimulationFreeze {
    private readonly _heldSystems = new Map<System, boolean>();
    private _level: FreezeLevel = FreezeLevel.None;

    public get level(): FreezeLevel {
        return this._level;
    }

    public apply(world: World, level: FreezeLevel): void {
        if (level === this._level) return;
        this._level = level;
        for (const [system, enabled] of this._heldSystems) system.enabled = enabled;
        this._heldSystems.clear();
        if (level === FreezeLevel.None) return;
        this.hold(world, gameplaySystems());
        if (level === FreezeLevel.Everything) this.hold(world, motionSystems());
    }

    private hold(world: World, ctors: readonly SystemCtor<System>[]): void {
        for (const ctor of ctors) {
            const system = world.tryGetSystem(ctor);
            if (system === undefined || this._heldSystems.has(system)) continue;
            this._heldSystems.set(system, system.enabled);
            system.enabled = false;
        }
    }
}
