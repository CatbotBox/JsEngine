import type {Component, ComponentOf, ComponentType} from "./component";
import type {ComponentLookup} from "./componentLookup";
import type {Entity} from "./entity";
import {getOwner} from "./ownership";

export function tryGetComponentForWrite<T extends Component, CT extends ComponentType<T>>(lookup: ComponentLookup<T, CT>, entity: Entity): ComponentOf<CT> | undefined {
    const archetype = getOwner(lookup.worldSource.world, entity);
    if (!archetype) return undefined;
    const componentStore = archetype.getColumn(lookup.token);
    if (!componentStore) return undefined;
    const row = archetype.getIndexOfEntity(entity);
    if (row === undefined) return undefined;
    componentStore.markBlockAt(row, archetype.changeStamps.current);
    return componentStore.get(row);
}
