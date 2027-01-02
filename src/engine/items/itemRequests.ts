import type {Entity} from "../core/entity";
import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {engineGameMessage} from "../network/gameMessageKinds";
import {GhostOwner} from "../network/ghostOwner";
import {NetworkClient, NetworkClientState} from "../network/networkClient";
import {NetworkId} from "../network/networkId";
import {NetworkServer} from "../network/networkServer";
import type {NetworkServerConnection} from "../network/networkServer";
import {ServerGhosts} from "../network/serverGhosts";
import {SAVED_COUNT, SAVED_TEXT, savedChoice, savedOptional, savedRecord} from "../saveData/savedShapes";
import type {SavedIn} from "../saveData/savedShapes";
import {ItemContainer, WornItems} from "./itemContainer";
import {itemRefusal} from "./itemRefusal";
import type {ItemRefusal, ItemRefusalReason} from "./itemRefusal";
import {Items} from "./items";
import {itemKindsOf, ItemTexts} from "./itemKinds";

const REQUEST_NUMBER = 250;
const ANSWER_NUMBER = 251;
const REQUESTS_PER_SECOND = 10;
const REQUESTS_AT_ONCE = 20;
const ANSWERS_PER_SECOND = 100;
const FIRST_REQUEST = 1;
const NOT_ASKED = 0;
const REASONS = Object.keys(new ItemTexts()) as ItemRefusalReason[];
export const ItemPart = {
    Bag: "bag",
    Worn: "worn",
} as const;

export type ItemPart = typeof ItemPart[keyof typeof ItemPart];

const PART = savedOptional(savedChoice<ItemPart>(Object.values(ItemPart)));
const MOVE_STEP = "move";
const DROP_STEP = "drop";

const REQUEST_SHAPE = savedRecord({
    request: SAVED_COUNT, step: savedChoice([MOVE_STEP, DROP_STEP]), from: SAVED_COUNT, place: SAVED_COUNT,
    fromPart: PART, toPart: PART, to: savedOptional(SAVED_COUNT), toPlace: savedOptional(SAVED_COUNT), count: savedOptional(SAVED_COUNT),
});
const ANSWER_SHAPE = savedRecord({request: SAVED_COUNT, refusal: savedOptional(savedRecord({reason: savedChoice(REASONS), text: SAVED_TEXT}))});

type ItemRequest = SavedIn<typeof REQUEST_SHAPE>;

export const ITEM_REQUEST = engineGameMessage({number: REQUEST_NUMBER, name: "item request", shape: REQUEST_SHAPE, perSecond: REQUESTS_PER_SECOND, atOnce: REQUESTS_AT_ONCE});
export const ITEM_ANSWER = engineGameMessage({number: ANSWER_NUMBER, name: "item answer", shape: ANSWER_SHAPE, perSecond: ANSWERS_PER_SECOND});

export interface AskedMove {
    readonly from: Entity;
    readonly place: number;
    readonly to: Entity;
    readonly toPlace?: number;
    readonly count?: number;
    readonly fromPart?: ItemPart;
    readonly toPart?: ItemPart;
}

export class ItemAnswers extends Resource {
    public refusal: ItemRefusal | undefined;
    public answered = NOT_ASKED;
    public asked = NOT_ASKED;

    public get isWaiting(): boolean {
        return this.asked > this.answered;
    }

    public take(request: number, refusal: ItemRefusal | undefined): void {
        this.answered = Math.max(this.answered, request);
        this.refusal = refusal;
    }
}

function containerOf(world: World, entity: Entity, part: ItemPart | undefined): ItemContainer | undefined {
    return part === ItemPart.Worn ? world.entityManager.getComponent<WornItems>(entity, WornItems) : world.entityManager.getComponent<ItemContainer>(entity, ItemContainer);
}

function usableContainer(world: World, items: Items, connection: NetworkServerConnection, ghostId: number | undefined, part: ItemPart | undefined): ItemContainer | ItemRefusal {
    const entity = ghostId === undefined ? undefined : world.resources.getOrCreate(ServerGhosts).ghostWithId(ghostId)?.entity, container = entity === undefined ? undefined : containerOf(world, entity, part);
    if (entity === undefined || container === undefined || !items.isOpen(container)) return items.refusal("notAllowed");
    if (world.entityManager.getComponent<GhostOwner>(entity, GhostOwner)?.connectionId === connection.id) return container;
    if (items.mayUse === undefined) return items.refusal("notAllowed");
    const text = items.mayUse(connection, entity);
    return text === undefined ? container : {reason: "notAllowed", text};
}

function drop(items: Items, connection: NetworkServerConnection, from: ItemContainer, {place, count}: ItemRequest): ItemRefusal | undefined {
    const stack = from.at(place), openBefore = items.openCount, to = items.dropPlace === undefined || stack.count === 0 ? undefined : items.dropPlace(connection, stack);
    if (to === undefined) return items.refusal(stack.count === 0 ? "notHere" : "cannotDrop");
    const refusal = items.move({from, place, to, count});
    if (refusal !== undefined && items.openCount > openBefore) items.discard(to);
    return refusal;
}

export function answerItemRequest(world: World, connection: NetworkServerConnection, request: ItemRequest): ItemRefusal | undefined {
    const items = world.resources.tryGet(Items);
    if (items === undefined) return itemRefusal(itemKindsOf(world), "notAllowed");
    const from = usableContainer(world, items, connection, request.from, request.fromPart);
    if (!(from instanceof ItemContainer)) return from;
    if (request.step === DROP_STEP) return drop(items, connection, from, request);
    const to = usableContainer(world, items, connection, request.to, request.toPart);
    if (!(to instanceof ItemContainer)) return to;
    return items.move({from, place: request.place, to, toPlace: request.toPlace, count: request.count});
}

export function receiveItemRequests(world: World, server: NetworkServer): void {
    server.receive(ITEM_REQUEST, (request, connection) => void server.send(connection, ITEM_ANSWER, {request: request.request, refusal: answerItemRequest(world, connection, request)}));
}

function ghostIdOf(world: World, entity: Entity): number | undefined {
    return world.entityManager.getComponent<NetworkId>(entity, NetworkId)?.id;
}

function send(world: World, answers: ItemAnswers, request: Omit<ItemRequest, "request">): boolean {
    const number = answers.asked + FIRST_REQUEST;
    if (!world.resources.get(NetworkClient).send(ITEM_REQUEST, {...request, request: number})) return false;
    answers.asked = number;
    return true;
}

function isOnline(world: World): boolean {
    return world.resources.tryGet(NetworkClient)?.state === NetworkClientState.Connected;
}

export function askToMoveItems(world: World, {from, place, to, toPlace, count, fromPart, toPart}: AskedMove): boolean {
    const answers = world.resources.getOrCreate(ItemAnswers);
    if (isOnline(world)) {
        const fromId = ghostIdOf(world, from), toId = ghostIdOf(world, to);
        return fromId !== undefined && toId !== undefined && send(world, answers, {step: MOVE_STEP, from: fromId, fromPart, place, to: toId, toPart, toPlace, count});
    }
    const items = world.resources.tryGet(Items), fromContainer = containerOf(world, from, fromPart), toContainer = containerOf(world, to, toPart);
    if (items === undefined || fromContainer === undefined || toContainer === undefined) return false;
    answers.take(++answers.asked, items.move({from: fromContainer, place, to: toContainer, toPlace, count}));
    return true;
}

export function askToDropItems(world: World, {from, place, count, fromPart}: Omit<AskedMove, "to">): boolean {
    const fromId = ghostIdOf(world, from);
    return isOnline(world) && fromId !== undefined && send(world, world.resources.getOrCreate(ItemAnswers), {step: DROP_STEP, from: fromId, fromPart, place, to: undefined, toPart: undefined, toPlace: undefined, count});
}
