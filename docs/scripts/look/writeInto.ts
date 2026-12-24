import type {Component, ComponentCtor, Entity, World} from "@jsengine/engine/core";

export function writeInto<Written extends Component>(world: World, entity: Entity, type: ComponentCtor<Written>, fields: Partial<Written>): void {
    const component = world.entityManager.getComponent<Written>(entity, type)!;
    for (const key of Object.keys(fields) as (keyof Written)[]) if (component[key] !== fields[key]) component[key] = fields[key]!;
}
