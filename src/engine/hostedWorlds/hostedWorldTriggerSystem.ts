import {PresentationSystemGroup} from "../core/presentationSystemGroup";
import type {System, SystemCtor} from "../core/system";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {RunOptions} from "../tasks/runOptions";
import {HostedWorld} from "./hostedWorld";
import {HostedWorldTask} from "./hostedWorldTask";

const RUNNING = "running";
const POLLED = "polled";
const SYNCHRONOUS = "synchronous";
const OWN_WORKER = "ownWorker";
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
            if (task.state !== RUNNING) return;
            const child = hosted.child, kind = options.mode.kind;
            if (kind === POLLED && child.placement === OWN_WORKER) child.worker.trigger();
            else if (kind === SYNCHRONOUS) task.runFrame();
        });
    }
}
