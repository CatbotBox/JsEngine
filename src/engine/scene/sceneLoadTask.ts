import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import type {World} from "../core/world";
import {FREE_RUNNING} from "../tasks/runOptions";
import {startTask, worldTaskEntityOf} from "../tasks/startTask";
import {TaskComponent, taskInProgress} from "../tasks/taskComponent";
import type {TaskContext} from "../tasks/taskComponent";
import {SceneLoader} from "./sceneLoader";
import type {PreparedScene, SceneLoadRequest} from "./sceneManager";

const DEFAULT_REQUEST: SceneLoadRequest = {};

export class SceneLoadTask extends TaskComponent<PreparedScene> {
    public constructor(private readonly scenes: SceneLoader, public readonly path: string, public readonly request: SceneLoadRequest = DEFAULT_REQUEST) {
        super();
    }

    public run(context: TaskContext<PreparedScene>): Promise<PreparedScene> {
        return this.scenes.prepare(this.path, context.signal);
    }

    public override finish(world: World, prepared: PreparedScene): void {
        this.scenes.loadPrepared(prepared, this.request);
    }
}

export function startSceneLoad(world: World, writer: EntityWriteOptions, entity: Entity, path: string, request: SceneLoadRequest = DEFAULT_REQUEST): SceneLoadTask {
    const task = new SceneLoadTask(world.resources.get(SceneLoader), path, request);
    startTask(world, writer, entity, task, FREE_RUNNING);
    return task;
}

export function sceneLoadInProgress(world: World, entity: Entity): boolean {
    return taskInProgress(world.entityManager.getComponent<SceneLoadTask>(entity, SceneLoadTask));
}

export function loadWorldScene(world: World, path: string): SceneLoadTask {
    return startSceneLoad(world, world.entityManager, worldTaskEntityOf(world), path);
}

export function worldSceneLoading(world: World): boolean {
    return sceneLoadInProgress(world, worldTaskEntityOf(world));
}
