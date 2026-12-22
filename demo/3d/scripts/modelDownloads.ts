import {ENTITIES_INCLUDING_DISABLED, getEntityCreationOrder} from "@jsengine/engine/core";
import type {Entity, EntityQuery, World} from "@jsengine/engine/core";
import {FREE_RUNNING, startTask} from "@jsengine/engine/tasks";
import {setParent} from "@jsengine/engine/translation";
import type {CatalogModel, Demo3dModelFiles} from "./modelCatalog";
import {ModelDownloadTask} from "./modelDownloadTask";

export interface ModelDownload {
    readonly entity: Entity;
    readonly task: ModelDownloadTask;
}

export type ModelDownloadQuery = EntityQuery<[typeof ModelDownloadTask]>;

function byCreationOrder(a: ModelDownload, b: ModelDownload): number {
    return getEntityCreationOrder(a.entity)! - getEntityCreationOrder(b.entity)!;
}

export function modelDownloadsIn(world: World, query: ModelDownloadQuery): ModelDownload[] {
    const downloads: ModelDownload[] = [];
    query.stream({read: {}}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => {
        downloads.push({entity, task: world.entityManager.getComponent<ModelDownloadTask>(entity, ModelDownloadTask)!});
    });
    return downloads.sort(byCreationOrder);
}

export function downloadOf(downloads: readonly ModelDownload[], model: CatalogModel): ModelDownload | undefined {
    return downloads.find(download => download.task.prefab.sourcePath === model.prefab.sourcePath);
}

export function startModelDownload(world: World, owner: Entity, model: CatalogModel, files: Demo3dModelFiles, failedOrNone: ModelDownload | undefined): ModelDownloadTask {
    const entityManager = world.entityManager;
    let entity = failedOrNone?.entity;
    if (entity === undefined) {
        entity = entityManager.createEntity(`${model.name} download`);
        setParent(entityManager, entity, owner);
    }
    const task = new ModelDownloadTask(files, model.prefab);
    startTask(world, entityManager, entity, task, FREE_RUNNING);
    return task;
}
