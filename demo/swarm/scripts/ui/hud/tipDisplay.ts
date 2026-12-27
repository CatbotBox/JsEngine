import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";

export const SwarmTip = {
    Move: "move",
    Bomb: "bomb",
    Augment: "augment",
} as const;

export type SwarmTip = typeof SwarmTip[keyof typeof SwarmTip];

export class SwarmTipDisplay extends Resource {
    public wanted: SwarmTip | undefined = undefined;
    public readonly shownThisRun = new Set<SwarmTip>();
    public readonly hiddenThisRun = new Set<SwarmTip>();

    public want(tip: SwarmTip): void {
        this.wanted = tip;
        if (!this.shownThisRun.has(tip)) this.hiddenThisRun.add(tip);
    }

    public wantedTipShown(): void {
        if (this.wanted === undefined) return;
        this.shownThisRun.add(this.wanted);
        this.hiddenThisRun.delete(this.wanted);
    }

    public forgetRun(): void {
        this.shownThisRun.clear();
        this.hiddenThisRun.clear();
    }
}

export function tipDisplayOf(world: World): SwarmTipDisplay {
    return world.resources.getOrCreate(SwarmTipDisplay);
}
