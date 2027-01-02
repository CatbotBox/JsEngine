import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {itemKindsOf, itemNumberSum} from "@jsengine/engine/items";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {CraftingConfig} from "../../generated/resources";
import {BelongingsSystem} from "../belongings/belongingsSystem";
import {belongingsOf} from "../belongings/ownBelongings";
import {isServing, playsAlone} from "../session";
import {WornEffects} from "./craftComponents";

const PERSON_ROWS = {write: {effects: WornEffects}};
const WITH_ENTITIES = {includeEntity: true} as const;
const PACE = "pace";
const CARRIES = "carries";

export class WornEffectsSystem extends System {
    private readonly _people = this.createEntityQuery([WornEffects]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [BelongingsSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(CraftingConfig);
        this.requireAnyForUpdate(this._people);
    }

    public onUpdate(): void {
        if (!isServing(this.world) && !playsAlone(this.world)) return;
        const kinds = itemKindsOf(this.world), {carriesAtFirst} = this.world.resources.get(CraftingConfig);
        this._people.stream(PERSON_ROWS, WITH_ENTITIES).consume(({entity, effects}) => {
            const belongings = belongingsOf(this.world, entity);
            if (belongings === undefined) return;
            const pacePercent = itemNumberSum(belongings.worn, kinds, PACE), mostWeight = carriesAtFirst + itemNumberSum(belongings.worn, kinds, CARRIES);
            if (effects.pacePercent !== pacePercent) effects.pacePercent = pacePercent;
            if (belongings.bag.mostWeight !== mostWeight) belongings.bag.mostWeight = mostWeight;
        });
    }
}
