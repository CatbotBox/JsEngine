import type {Entity, World} from "@jsengine/engine/core";
import {ItemContainer, WornItems} from "@jsengine/engine/items";
import type {Belongings} from "../crafting/tools";

export function belongingsOf({entityManager}: World, person: Entity): Belongings | undefined {
    const bag = entityManager.getComponent<ItemContainer>(person, ItemContainer), worn = entityManager.getComponent<WornItems>(person, WornItems);
    return bag === undefined || worn === undefined ? undefined : {bag, worn};
}
