import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {startHostedWorld} from "@jsengine/engine/hostedWorlds";
import type {HostedWorker} from "@jsengine/engine/hostedWorlds";
import {FREE_RUNNING} from "@jsengine/engine/tasks";
import type {RunMode} from "@jsengine/engine/tasks";
import {EditorAppProject} from "./editorAppProject";

export const PROJECT_WORLD_ENTITY_NAME = "Project World";
export const PROJECT_WORLD_RUN_MODE: RunMode = FREE_RUNNING;

export class EditorAppProjectHostingSystem extends System {
    private _project!: EditorAppProject;
    private _hostedWorker: HostedWorker | undefined = undefined;
    private _entity: Entity = NULL_ENTITY;

    protected onCreate(): void {
        this._project = this.world.resources.getOrCreate(EditorAppProject);
    }

    onUpdate(): void {
        const workerOrNone = this._project.session?.hostedWorker;
        if (workerOrNone === this._hostedWorker) return;
        this._hostedWorker = workerOrNone;
        const entityManager = this.entityManager;
        if (workerOrNone === undefined) {
            if (entityManager.exists(this._entity)) entityManager.destroyEntity(this._entity);
            this._entity = NULL_ENTITY;
            return;
        }
        if (!entityManager.exists(this._entity)) this._entity = entityManager.createEntity(PROJECT_WORLD_ENTITY_NAME);
        startHostedWorld(this.world, entityManager, this._entity, {placement: "ownWorker", worker: workerOrNone}, PROJECT_WORLD_RUN_MODE);
    }
}
