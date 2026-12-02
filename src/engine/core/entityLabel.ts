import type {Entity} from "./entity";
import type {World} from "./world";

const UNNAMED = "unnamed";

export function entityLabel(world: World, entity: Entity): string {
    return `"${world.entityManager.nameOf(entity) ?? UNNAMED}" (entity ${entity})`;
}
