import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";
import {LandLook} from "../../generated/resources";
import {LandCrown} from "./landComponents";

const STILL_MS = 0;
const CROWN_ROWS = {read: {crown: LandCrown}, write: {position: LocalPosition}};

export class LandWindSystem extends System {
    private readonly _crowns = this.createEntityQuery([LandCrown, LocalPosition]);
    private _blownMs = STILL_MS;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(LandLook);
        this.requireAnyForUpdate(this._crowns);
    }

    public onUpdate(): void {
        const {swayUnits, swaysPerSecond, gustUnits} = this.world.resources.get(LandLook).wind;
        this._blownMs += this.world.loopTiming.tickDeltaMs;
        const turn = this._blownMs / MS_PER_SECOND * swaysPerSecond * 2 * Math.PI;
        this._crowns.stream(CROWN_ROWS).consume(({crown, position}) => {
            if (!crown.sways) return Unchanged;
            const x = crown.restingX + Math.round(Math.sin(turn + crown.restingX / gustUnits + crown.wave * swayUnits)) * swayUnits;
            if (x === position.x) return Unchanged;
            position.x = x;
            return undefined;
        });
    }
}
