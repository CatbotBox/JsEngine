import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {isEmptyPlace, ItemContainer, itemKindsOf, openItems, SavedItemStore, WornItems} from "@jsengine/engine/items";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {SavedWorld} from "@jsengine/engine/savedWorlds";
import {JobsConfig} from "../../generated/resources";
import {wornAt, WornPlace} from "../crafting/tools";
import {NO_JOB, Worker} from "../jobs/jobComponents";
import {jobWithTool} from "../jobs/jobList";
import {isServing, playsAlone} from "../session";
import {NO_RECORD, PlayerRecord} from "./belongingsComponents";
import {belongingsOf} from "./ownBelongings";

const PERSON_ROWS = {read: {record: PlayerRecord}, write: {worker: Worker}};
const WITH_ENTITIES = {includeEntity: true} as const;

export function bagKeyOf({key}: Readonly<Pick<PlayerRecord, "key">>): string {
    return `bag/${key}`;
}

export function wornKeyOf({key}: Readonly<Pick<PlayerRecord, "key">>): string {
    return `worn/${key}`;
}

export class BelongingsSystem extends System {
    private readonly _people = this.createEntityQuery([PlayerRecord, Worker, ItemContainer, WornItems]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(SavedWorld);
        this.requireResourceForUpdate(JobsConfig);
    }

    public onUpdate(): void {
        if (!isServing(this.world) && !playsAlone(this.world)) return;
        const {resources} = this.world, items = openItems(this.world, new SavedItemStore(resources.get(SavedWorld))), jobs = resources.get(JobsConfig), kinds = itemKindsOf(this.world);
        this._people.stream(PERSON_ROWS, WITH_ENTITIES).consume(({entity, record, worker}) => {
            const belongings = belongingsOf(this.world, entity);
            if (belongings === undefined || record.key === NO_RECORD) return;
            const {bag, worn} = belongings;
            if (!items.isOpen(bag)) items.open(bag, bagKeyOf(record));
            if (!items.isOpen(worn)) items.open(worn, wornKeyOf(record));
            const held = wornAt(worn, WornPlace.Hand), job = isEmptyPlace(held) ? NO_JOB : jobWithTool(jobs, kinds.kindOf(held.kind)?.tags ?? []);
            if (worker.job !== job) worker.job = job;
        });
    }
}
