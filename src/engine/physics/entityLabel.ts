import type {Entity} from "../core/entity";
import type {World} from "../core/world";

const UNNAMED = "unnamed";

export function entityLabel(world: World, entity: Entity): string {
    return `"${world.entityManager.nameOf(entity) ?? UNNAMED}" (entity ${entity})`;
}
