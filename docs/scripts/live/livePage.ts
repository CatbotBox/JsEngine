import type {World} from "@jsengine/engine/core";
import {pageWorldsOf} from "../page/pageWorlds";
import type {PageWorld} from "../page/pageWorlds";
import type {ReaderPage} from "../text/pageTexts";
import {showsPageScenes} from "./drawings";
import type {FrameTime} from "./frameTime";
import {LiveWorld} from "./liveWorld";
import type {WorldPlace} from "./worldPlace";

export class LivePage {
    public readonly plans: readonly PageWorld[];
    public readonly worlds: readonly LiveWorld[];

    public constructor(world: World, public readonly page: ReaderPage, time: FrameTime) {
        this.plans = pageWorldsOf(page.blocks, showsPageScenes(world));
        this.worlds = this.plans.map(plan => new LiveWorld(world, plan, time));
    }

    public attach(places: readonly (WorldPlace | undefined)[]): void {
        this.worlds.forEach((world, index) => world.attach(places[index]));
    }

    public end(): void {
        for (const world of this.worlds) world.end();
    }
}
