import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import {engineGameMessage} from "../network/gameMessageKinds";
import {NetworkId} from "../network/networkId";
import {NetworkLinkState} from "../network/networkLink";
import type {NetworkServer, NetworkServerConnection} from "../network/networkServer";
import {PrivateViewers} from "../network/privateViewers";
import {ServerGhosts} from "../network/serverGhosts";
import {ComponentType} from "../core/componentType";
import {SAVED_COUNT, SAVED_TEXT, savedChoice, savedOptional, savedRecord} from "../saveData/savedShapes";
import type {SavedIn} from "../saveData/savedShapes";
import {isRefusal, usableContainerOf, useRefusalOf} from "./itemAccess";
import {componentOfPart, ITEM_PART_SHAPE, ItemPart} from "./itemPart";
import type {ItemRefusal} from "./itemRefusal";
import {Items} from "./items";

const REQUEST_NUMBER = 252;
const END_NUMBER = 253;
const REQUESTS_PER_SECOND = 5;
const REQUESTS_AT_ONCE = 10;
const ENDS_PER_SECOND = 100;
const LARGEST_END_BYTES = 2048;
const DONE = undefined;
const PARTS = [ItemPart.Bag, ItemPart.Worn];

export const ContainerWish = {
    Open: "open",
    Close: "close",
} as const;

const REQUEST_SHAPE = savedRecord({request: SAVED_COUNT, wish: savedChoice([ContainerWish.Open, ContainerWish.Close]), at: SAVED_COUNT, part: ITEM_PART_SHAPE});
const END_SHAPE = savedRecord({at: SAVED_COUNT, part: ITEM_PART_SHAPE, text: savedOptional(SAVED_TEXT)});

type ContainerRequest = SavedIn<typeof REQUEST_SHAPE>;

export const CONTAINER_REQUEST = engineGameMessage({number: REQUEST_NUMBER, name: "item container request", shape: REQUEST_SHAPE, perSecond: REQUESTS_PER_SECOND, atOnce: REQUESTS_AT_ONCE});
export const CONTAINER_END = engineGameMessage({number: END_NUMBER, name: "item container end", shape: END_SHAPE, perSecond: ENDS_PER_SECOND, maxBytes: LARGEST_END_BYTES});

interface OpenView {
    readonly entity: Entity;
    readonly part: ItemPart;
}

function openViewsOf(world: World, connection: NetworkServerConnection): readonly OpenView[] {
    return world.resources.getOrCreate(PrivateViewers).viewsOf(connection).flatMap(({entity, type}) => {
        const part = PARTS.find(each => ComponentType.of(componentOfPart(each)).id === type.id);
        return part === undefined ? [] : [{entity, part}];
    });
}

export function answerContainerRequest(world: World, connection: NetworkServerConnection, {wish, at, part = ItemPart.Bag}: ContainerRequest): ItemRefusal | undefined {
    const viewers = world.resources.getOrCreate(PrivateViewers);
    if (wish === ContainerWish.Close) {
        const entity = world.resources.getOrCreate(ServerGhosts).ghostWithId(at)?.entity;
        if (entity !== undefined) viewers.hide(connection, entity, componentOfPart(part));
        return DONE;
    }
    const usable = usableContainerOf(world, connection, at, part);
    if (isRefusal(usable)) return usable;
    const views = openViewsOf(world, connection), items = world.resources.get(Items);
    if (views.some(view => view.entity === usable.entity && view.part === part)) return DONE;
    if (views.length >= items.mostOpenForEach) return items.refusal("tooManyOpen");
    viewers.show(connection, usable.entity, componentOfPart(part));
    return DONE;
}

export function endViewsWithoutRight(world: World, server: NetworkServer): void {
    const viewers = world.resources.tryGet(PrivateViewers);
    if (viewers === undefined) return;
    for (const connection of server.connections) {
        for (const {entity, part} of openViewsOf(world, connection)) {
            const isConnected = connection.link.state === NetworkLinkState.Open, refusal = isConnected ? useRefusalOf(world, connection, entity, part) : undefined;
            if (isConnected && refusal === undefined) continue;
            viewers.hide(connection, entity, componentOfPart(part));
            const at = world.entityManager.exists(entity) ? world.entityManager.getComponent<NetworkId>(entity, NetworkId)?.id : undefined;
            if (isConnected && at !== undefined) server.send(connection, CONTAINER_END, {at, part, text: refusal!.text});
        }
    }
}
