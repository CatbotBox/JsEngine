import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {InteractionSystem, Interactor} from "@jsengine/engine/interaction";
import {InterpolatedGhost, PredictedSimulationGroup} from "@jsengine/engine/network";
import {JobsConfig} from "../../generated/resources";
import {ToolPeg, Worker} from "./jobComponents";
import {jobNumberOf} from "./jobList";

const WORKER_ROWS = {read: {interactor: Interactor}, write: {worker: Worker}};

export class TakeToolSystem extends System {
    private readonly _workers = this.createEntityQuery([Worker, Interactor], [InterpolatedGhost]);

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
        const config = this.world.resources.get(JobsConfig);
        this._workers.stream(WORKER_ROWS).consume(({interactor, worker}) => {
            const peg = interactor.isPressed ? this.entityManager.getComponent<ToolPeg>(interactor.spot, ToolPeg) : undefined;
            if (peg === undefined) return Unchanged;
            worker.job = jobNumberOf(config, peg.job);
            return undefined;
        });
    }
}
