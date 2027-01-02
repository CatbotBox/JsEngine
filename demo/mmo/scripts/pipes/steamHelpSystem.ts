import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {InteractionSystem} from "@jsengine/engine/interaction";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {PipesConfig} from "../../generated/resources";
import {PipeWork, PipeWorkStage} from "./pipeComponents";
import {SteamHelp} from "./steamHelp";

const WORK_ROWS = {read: {work: PipeWork}};

export class SteamHelpSystem extends System {
    private readonly _works = this.createEntityQuery([PipeWork]);

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [InteractionSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(PipesConfig);
    }

    public onUpdate(): void {
        const {resources} = this.world, {works} = resources.get(PipesConfig), {kinds} = resources.getOrCreate(SteamHelp);
        kinds.clear();
        this._works.stream(WORK_ROWS).consume(({work}) => {
            if (work.stage === PipeWorkStage.Awake) kinds.add(works[work.work].helps);
        });
    }
}
