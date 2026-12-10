import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";

const NO_TICKS = 0;

export class HeldTicks extends Resource {
    private _count = NO_TICKS;

    public get count(): number {
        return this._count;
    }

    public hold(ticks: number): void {
        this._count += ticks;
    }
}

export function heldTicksOf(world: World): number {
    return world.resources.tryGet(HeldTicks)?.count ?? NO_TICKS;
}

export function simulatedTickOf(world: World): number {
    return world.time.tickCount - heldTicksOf(world);
}
