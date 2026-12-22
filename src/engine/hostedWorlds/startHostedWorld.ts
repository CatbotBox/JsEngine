import type {Entity} from "../core/entity";
import {entityLabel} from "../core/entityLabel";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import type {World} from "../core/world";
import {runRepeatOf} from "../tasks/runOptions";
import type {RunMode, TaskRunMode} from "../tasks/runOptions";
import {addOrReplaceComponent, startTask} from "../tasks/startTask";
import {HostedWorld} from "./hostedWorld";
import type {HostedChild} from "./hostedWorld";
import {HostedWorldTask} from "./hostedWorldTask";

const SYNCHRONOUS_OWN_WORKER = "a world in its own worker cannot run synchronously, since its parent would have to block on another worker; host it freeRunning or polled";
const REPEATED_OWN_WORKER = "a world in its own worker cannot start again once its worker has failed; host it with repeat once";

function ownWorkerRunModeOf(world: World, entity: Entity, mode: RunMode): TaskRunMode {
    if (mode.kind === "synchronous") throw new Error(`startHostedWorld on ${entityLabel(world, entity)}: ${SYNCHRONOUS_OWN_WORKER}`);
    if (runRepeatOf(mode) === "untilRemoved") throw new Error(`startHostedWorld on ${entityLabel(world, entity)}: ${REPEATED_OWN_WORKER}`);
    return mode;
}

export function startHostedWorld(world: World, writer: EntityWriteOptions, entity: Entity, child: HostedChild, mode: RunMode): HostedWorldTask {
    const taskMode = ownWorkerRunModeOf(world, entity, mode);
    const task = new HostedWorldTask(child, () => world.platform.now());
    addOrReplaceComponent(writer, entity, new HostedWorld(child));
    startTask(world, writer, entity, task, taskMode);
    return task;
}
