import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import {GhostOwner} from "../network/ghostOwner";
import {NetworkId} from "../network/networkId";
import type {NetworkServerConnection} from "../network/networkServer";
import {ServerGhosts} from "../network/serverGhosts";
import type {ItemContainer} from "./itemContainer";
import {itemKindsOf} from "./itemKinds";
import {componentOfPart, ItemPart} from "./itemPart";
import {itemRefusal} from "./itemRefusal";
import type {ItemRefusal} from "./itemRefusal";
import {Items} from "./items";

const LONGEST_TEXT_CHARACTERS = 250;
const NO_REFUSAL = undefined;

interface UsableContainer {
    readonly entity: Entity;
    readonly container: ItemContainer;
}

export function containerOn(world: World, entity: Entity, part: ItemPart = ItemPart.Bag): ItemContainer | undefined {
    return world.entityManager.getComponent<ItemContainer>(entity, componentOfPart(part));
}

export function useRefusalOf(world: World, connection: NetworkServerConnection, entity: Entity, part: ItemPart = ItemPart.Bag): ItemRefusal | undefined {
    const items = world.resources.tryGet(Items), {entityManager} = world, notAllowed = (): ItemRefusal => itemRefusal(itemKindsOf(world), "notAllowed");
    if (items === undefined || !entityManager.exists(entity)) return notAllowed();
    const container = containerOn(world, entity, part), ghostId = entityManager.getComponent<NetworkId>(entity, NetworkId)?.id;
    if (container === undefined || ghostId === undefined || !items.isOpen(container) || world.resources.getOrCreate(ServerGhosts).connectionGhostOf(connection.id, ghostId) === undefined) return notAllowed();
    if (entityManager.getComponent<GhostOwner>(entity, GhostOwner)?.connectionId === connection.id) return NO_REFUSAL;
    if (items.mayUse === undefined) return notAllowed();
    const text = items.mayUse(connection, entity, part);
    return text === undefined ? NO_REFUSAL : {reason: "notAllowed", text: text.slice(0, LONGEST_TEXT_CHARACTERS)};
}

export function usableContainerOf(world: World, connection: NetworkServerConnection, ghostId: number | undefined, part: ItemPart | undefined): UsableContainer | ItemRefusal {
    const entity = ghostId === undefined ? undefined : world.resources.getOrCreate(ServerGhosts).ghostWithId(ghostId)?.entity;
    if (entity === undefined) return itemRefusal(itemKindsOf(world), "notAllowed");
    return useRefusalOf(world, connection, entity, part) ?? {entity, container: containerOn(world, entity, part)!};
}

export function isRefusal(result: UsableContainer | ItemRefusal): result is ItemRefusal {
    return "reason" in result;
}
