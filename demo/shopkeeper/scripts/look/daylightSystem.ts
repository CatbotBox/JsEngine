import {INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {ShopDaylight} from "../components";
import {ShopDecorSystem} from "../decorSystem";
import {customersPerDayOf} from "../shopEvents";
import {ShopSystem} from "../shopSystem";
import {lightOn} from "./daylight";
import {ShopConfig, ShopPeople, ShopPhase, ShopState} from "../../generated/resources";

const SURFACES = {read: {daylight: ShopDaylight}, write: {sprite: Sprite}};
const CLOSED_PHASES: readonly ShopPhase[] = [ShopPhase.Auction, ShopPhase.DayOver, ShopPhase.Bankrupt, ShopPhase.Won];
const EVENING = 1;
const STEPS_PER_DAY = 48;

export class ShopDaylightSystem extends ShopSystem {
    private readonly _surfaces = this.createEntityQuery([ShopDaylight, Sprite]);
    private _dayShare = 0;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopDecorSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        this.requireAnyForUpdate(this._surfaces);
    }

    onUpdate(): void {
        const {daylight} = this.world.resources.get(ShopConfig), reached = this.reachedShare();
        const followed = this._dayShare + daylight.followSharePerSecond * this.world.time.deltaTimeMs / MS_PER_SECOND;
        this._dayShare = reached < this._dayShare || this.isOnTitle() ? reached : Math.min(reached, followed);
        const shown = Math.round(this._dayShare * STEPS_PER_DAY) / STEPS_PER_DAY;
        this._surfaces.stream(SURFACES, INCLUDING_DISABLED).consume(({daylight: {surface}, sprite}) => {
            const {tint, opacity} = lightOn(surface, daylight.hours, shown);
            if (sprite.tint === tint && sprite.opacity === opacity) return Unchanged;
            sprite.tint = tint;
            sprite.opacity = opacity;
            return undefined;
        });
    }

    private isOnTitle(): boolean {
        return this.world.resources.get(ShopState).phase === ShopPhase.Title;
    }

    private reachedShare(): number {
        const config = this.world.resources.get(ShopConfig), state = this.world.resources.get(ShopState);
        if (this.isOnTitle()) return config.daylight.titleShare;
        return CLOSED_PHASES.includes(state.phase) ? EVENING : state.customersServed / customersPerDayOf(config, this.world.resources.get(ShopPeople), state);
    }
}
