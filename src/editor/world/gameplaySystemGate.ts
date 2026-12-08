import {System} from "../../engine/core";
import type {SystemCtor, World} from "../../engine/core";

// A gated root system on purpose: it counts only ticks in which gameplay ran, which is what step and play report.
export class GameplayTickCounterSystem extends System {
    public ticks = 0;

    public onUpdate(): void {
        this.ticks++;
    }
}

export class GameplaySystemGate {
    private readonly enabledBeforeSuspend = new Map<System, boolean>();
    private readonly gated: SystemCtor<System>[];

    public constructor(private readonly world: World, gameplaySystems: readonly SystemCtor<System>[]) {
        this.gated = [GameplayTickCounterSystem, ...gameplaySystems];
    }

    public addGameplaySystems(systems: readonly SystemCtor<System>[]): void {
        for (const system of systems) if (!this.gated.includes(system)) this.gated.push(system);
    }

    public gameplaySystems(): System[] {
        const live: System[] = [];
        for (const ctor of this.gated) {
            const system = this.world.tryGetSystem(ctor);
            if (system !== undefined && !system.derivesOnlyPresentation() && !live.includes(system)) live.push(system);
        }
        return live;
    }

    public holds(system: System): boolean {
        return this.enabledBeforeSuspend.has(system);
    }

    public enabledBeforeHold(system: System): boolean {
        return this.enabledBeforeSuspend.get(system) ?? system.enabled;
    }

    public suspend(): void {
        for (const system of this.gameplaySystems()) this.hold(system);
    }

    public admitOnly(admitted: (system: System) => boolean): void {
        for (const system of this.gameplaySystems()) {
            if (admitted(system)) this.release(system);
            else this.hold(system);
        }
    }

    public resume(): void {
        const live = new Set(this.gameplaySystems());
        for (const [system, enabled] of this.enabledBeforeSuspend) {
            if (live.has(system)) system.enabled = enabled;
        }
        this.enabledBeforeSuspend.clear();
    }

    private hold(system: System): void {
        if (!this.enabledBeforeSuspend.has(system)) this.enabledBeforeSuspend.set(system, system.enabled);
        system.enabled = false;
    }

    private release(system: System): void {
        const enabled = this.enabledBeforeSuspend.get(system);
        if (enabled === undefined) return;
        this.enabledBeforeSuspend.delete(system);
        system.enabled = enabled;
    }
}
