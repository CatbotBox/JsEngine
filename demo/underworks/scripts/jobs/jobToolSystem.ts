import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {InteractionSystem, Interactor, NO_TOOL} from "@jsengine/engine/interaction";
import {InterpolatedGhost, PredictedSimulationGroup} from "@jsengine/engine/network";
import {JobsConfig} from "../../generated/resources";
import {DiggerWalkSystem} from "../diggers/diggerWalkSystem";
import {Worker} from "./jobComponents";
import {jobOf} from "./jobList";

const WORKER_ROWS = {read: {worker: Worker}, write: {interactor: Interactor}};

export class JobToolSystem extends System {
    private readonly _workers = this.createEntityQuery([Worker, Interactor], [InterpolatedGhost]);

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [DiggerWalkSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [InteractionSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobsConfig);
        this.requireAnyForUpdate(this._workers);
    }

    public onUpdate(): void {
        const config = this.world.resources.get(JobsConfig);
        this._workers.stream(WORKER_ROWS).consume(({worker, interactor}) => {
            const tool = jobOf(config, worker.job)?.tool ?? NO_TOOL;
            if (interactor.tool === tool) return Unchanged;
            interactor.tool = tool;
            return undefined;
        });
    }
}
