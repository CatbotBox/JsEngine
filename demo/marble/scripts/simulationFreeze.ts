import type {System, SystemCtor, World} from "@jsengine/engine/core";
import {AngularMotionSystem} from "@jsengine/engine/motion";
import {PhysicsSystemGroup} from "@jsengine/engine/physics";
import {MovingPlatformSystem} from "./platform";
import {SparkleSystem} from "./sparkles";
import {MarbleTiltSystem} from "./tilt";

export const Simulation = {
    Running: "running",
    Frozen: "frozen",
} as const;

export type Simulation = typeof Simulation[keyof typeof Simulation];

function frozenSystems(): readonly SystemCtor<System>[] {
    return [PhysicsSystemGroup, AngularMotionSystem, MovingPlatformSystem, MarbleTiltSystem, SparkleSystem];
}

export class SimulationFreeze {
    private readonly _heldSystems = new Map<System, boolean>();
    private _simulation: Simulation = Simulation.Running;

    public apply(world: World, simulation: Simulation): void {
        if (simulation === this._simulation) return;
        this._simulation = simulation;
        if (simulation === Simulation.Running) {
            for (const [system, enabled] of this._heldSystems) system.enabled = enabled;
            this._heldSystems.clear();
            return;
        }
        for (const ctor of frozenSystems()) {
            const system = world.tryGetSystem(ctor);
            if (system === undefined || this._heldSystems.has(system)) continue;
            this._heldSystems.set(system, system.enabled);
            system.enabled = false;
        }
    }
}
