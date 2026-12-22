import type {Entity} from "../core/entity";
import {entityLabel} from "../core/entityLabel";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import type {World} from "../core/world";
import {runRepeatOf} from "../tasks/runOptions";
import type {RunMode} from "../tasks/runOptions";
import {addOrReplaceComponent, startTaskInMode} from "../tasks/startTask";
import {HostedWorld} from "./hostedWorld";
import type {HostedChild} from "./hostedWorld";
import {HostedWorldTask} from "./hostedWorldTask";
import {ChildClock} from "./sameWorkerFrames";

const SYNCHRONOUS_OWN_WORKER = "a world in its own worker cannot run synchronously, since its parent would have to block on another worker; host it freeRunning or polled";
const REPEATED_OWN_WORKER = "a world in its own worker cannot start again once its worker has failed; host it with repeat once";
const POLLED_SAME_WORKER = "a world in the same worker cannot run polled, since it could not run alongside its parent and would run synchronously one frame late; host it synchronous or freeRunning";
const REPEATED_SAME_WORKER = "a world in the same worker cannot start again once it has failed and stopped; host it with repeat once";

function refusalOf(child: HostedChild, mode: RunMode): string | undefined {
    const repeated = runRepeatOf(mode) === "untilRemoved";
    if (child.placement === "ownWorker") {
        if (mode.kind === "synchronous") return SYNCHRONOUS_OWN_WORKER;
        return repeated ? REPEATED_OWN_WORKER : undefined;
    }
    if (mode.kind === "polled") return POLLED_SAME_WORKER;
    return repeated ? REPEATED_SAME_WORKER : undefined;
}

export function startHostedWorld(world: World, writer: EntityWriteOptions, entity: Entity, child: HostedChild, mode: RunMode): HostedWorldTask {
    const refusal = refusalOf(child, mode);
    if (refusal !== undefined) throw new Error(`startHostedWorld on ${entityLabel(world, entity)}: ${refusal}`);
    const clock = mode.kind === "synchronous" ? ChildClock.ParentFrames : ChildClock.Own;
    const task = new HostedWorldTask(child, () => world.platform.now(), clock);
    startTaskInMode(world, writer, entity, task, mode);
    addOrReplaceComponent(writer, entity, new HostedWorld(child));
    return task;
}
