import {PresentationSystemGroup} from "../core/presentationSystemGroup";
import type {System, SystemCtor} from "../core/system";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {RunOptions} from "../tasks/runOptions";
import {HostedWorld} from "./hostedWorld";
import {HostedWorldTask} from "./hostedWorldTask";

const RUNNING = "running";
const POLLED = "polled";
const HOSTED_WORLD_COMPONENTS = {read: {hosted: HostedWorld, options: RunOptions, task: HostedWorldTask}};

export class HostedWorldTriggerSystem extends PresentationSystemGroup {
    private readonly _hostedWorlds = this.createEntityQuery([HostedWorld, RunOptions, HostedWorldTask]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this._hostedWorlds);
    }

    override onUpdate(): void {
        this._hostedWorlds.stream(HOSTED_WORLD_COMPONENTS).consume(({hosted, options, task}) => {
            if (options.mode.kind === POLLED && task.state === RUNNING) hosted.child.worker.trigger();
        });
    }
}
