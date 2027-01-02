import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {InteractionSystem, Interactor} from "@jsengine/engine/interaction";
import {itemKindsOf, Items} from "@jsengine/engine/items";
import {GhostOwner, InterpolatedGhost, PredictedSimulationGroup} from "@jsengine/engine/network";
import {JobsConfig} from "../../generated/resources";
import {tellRefusal} from "../belongings/notices";
import {belongingsOf} from "../belongings/ownBelongings";
import {takeBasicTool} from "../crafting/tools";
import {isServing, playsAlone} from "../session";
import {ToolPeg, Worker} from "./jobComponents";
import {jobNumberOf, jobOf} from "./jobList";

const WORKER_ROWS = {read: {interactor: Interactor, owner: GhostOwner}, write: {worker: Worker}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class TakeToolSystem extends System {
    private readonly _workers = this.createEntityQuery([Worker, Interactor, GhostOwner], [InterpolatedGhost]);

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [InteractionSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobsConfig);
        this.requireAnyForUpdate(this._workers);
    }

    public onUpdate(): void {
        const config = this.world.resources.get(JobsConfig), decides = isServing(this.world) || playsAlone(this.world);
        this._workers.stream(WORKER_ROWS, WITH_ENTITIES).consume(({entity, interactor, owner, worker}) => {
            const peg = interactor.isPressed ? this.entityManager.getComponent<ToolPeg>(interactor.spot, ToolPeg) : undefined;
            if (peg === undefined) return Unchanged;
            const job = jobNumberOf(config, peg.job);
            if (decides && !this.givesTool(entity, owner.connectionId, jobOf(config, job)?.basicTool ?? "")) return Unchanged;
            worker.job = job;
            return undefined;
        });
    }

    private givesTool(person: Entity, connectionId: number, kind: string): boolean {
        const items = this.world.resources.tryGet(Items), belongings = belongingsOf(this.world, person);
        if (items === undefined || belongings === undefined || !items.isOpen(belongings.worn)) return false;
        return !tellRefusal(this.world, connectionId, takeBasicTool(items, itemKindsOf(this.world), belongings, kind));
    }
}
