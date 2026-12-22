import {SpriteAnimationSystem, TweenPositionSystem, TweenUiOffsetSystem} from "@jsengine/engine/animation";
import type {System, SystemCtor, World} from "@jsengine/engine/core";
import {ShopCustomerSystem} from "./customerSystem";
import {ShopEmoteSystem} from "./emoteSystem";

function frozenSystems(): readonly SystemCtor<System>[] {
    return [ShopCustomerSystem, ShopEmoteSystem, SpriteAnimationSystem, TweenPositionSystem, TweenUiOffsetSystem];
}

export class SimulationFreeze {
    private readonly _heldSystems = new Map<System, boolean>();
    private _frozen = false;

    public apply(world: World, frozen: boolean): void {
        if (frozen === this._frozen) return;
        this._frozen = frozen;
        if (!frozen) {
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
