import type {System, SystemCtor} from "./system";
import type {World} from "./world";

const NO_SYSTEMS: readonly SystemCtor<System>[] = [];

export class HeldSystems {
    private readonly _enabledBefore = new Map<System, boolean>();
    private _held: readonly SystemCtor<System>[] = NO_SYSTEMS;

    public holdOnly(world: World, systems: readonly SystemCtor<System>[]): void {
        if (systems === this._held) return;
        this.release();
        this._held = systems;
        for (const ctor of systems) {
            const system = world.tryGetSystem(ctor);
            if (system === undefined || this._enabledBefore.has(system)) continue;
            this._enabledBefore.set(system, system.enabled);
            system.enabled = false;
        }
    }

    public release(): void {
        for (const [system, enabled] of this._enabledBefore) system.enabled = enabled;
        this._enabledBefore.clear();
        this._held = NO_SYSTEMS;
    }
}
