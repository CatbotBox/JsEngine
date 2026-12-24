import type {Component} from "../core/component";
import type {ComponentCtor} from "../core/componentType";
import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import {EntityManager} from "../core/entityManager";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {RunOptions} from "./runOptions";
import type {RunMode, TaskRunMode} from "./runOptions";
import type {TaskComponent} from "./taskComponent";
import {TaskSystem} from "./taskSystem";

const WORLD_TASK_ENTITY_NAME = "World Tasks";

export class WorldTaskEntity extends Resource {
    public entity: Entity = NULL_ENTITY;
}

export function addOrReplaceComponent(writer: EntityWriteOptions, entity: Entity, component: Component): void {
    if (writer instanceof EntityManager && !writer.hasComponent(entity, component.constructor as ComponentCtor<Component>)) writer.addComponent(entity, component);
    else writer.setComponent(entity, component);
}

export function startTask(world: World, writer: EntityWriteOptions, entity: Entity, task: TaskComponent, mode: TaskRunMode): void {
    startTaskInMode(world, writer, entity, task, mode);
}

export function startTaskInMode(world: World, writer: EntityWriteOptions, entity: Entity, task: TaskComponent, mode: RunMode): void {
    if (!world.hasSystem(TaskSystem)) {
        throw new Error(`startTask: this world has no TaskSystem to run ${task.constructor.name}; name startTask or a task class in code so the generator adds TASK_SYSTEMS, or call createSystems(world, TASK_SYSTEMS)`);
    }
    const resimulatedOrNone = world.resimulatedSystemUpdating();
    if (resimulatedOrNone !== undefined) {
        const systemName = resimulatedOrNone.system.constructor.name, groupName = resimulatedOrNone.group.constructor.name;
        throw new Error(`startTask: ${systemName} runs in ${groupName}, which can resimulate a tick and would start ${task.constructor.name} again each time; start tasks from a system outside ${groupName}`);
    }
    addOrReplaceComponent(writer, entity, new RunOptions(mode));
    addOrReplaceComponent(writer, entity, task);
}

function namedWorldTaskEntityOrNone(world: World): Entity | undefined {
    for (const entity of world.entities()) if (world.entityManager.nameOf(entity) === WORLD_TASK_ENTITY_NAME) return entity;
    return undefined;
}

export function worldTaskEntityOf(world: World): Entity {
    const holder = world.resources.getOrCreate(WorldTaskEntity);
    if (!world.entityManager.exists(holder.entity)) holder.entity = namedWorldTaskEntityOrNone(world) ?? world.entityManager.createEntity(WORLD_TASK_ENTITY_NAME);
    return holder.entity;
}
