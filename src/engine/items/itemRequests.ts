import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import {engineGameMessage} from "../network/gameMessageKinds";
import {NetworkClient, NetworkClientState} from "../network/networkClient";
import {NetworkId} from "../network/networkId";
import type {NetworkServer, NetworkServerConnection} from "../network/networkServer";
import {SAVED_COUNT, SAVED_TEXT, savedChoice, savedOptional, savedRecord} from "../saveData/savedShapes";
import type {SavedIn} from "../saveData/savedShapes";
import {answerContainerRequest, CONTAINER_REQUEST} from "./containerRequests";
import {containerOn, isRefusal, usableContainerOf} from "./itemAccess";
import {ItemAnswers} from "./itemAnswers";
import type {ItemContainer} from "./itemContainer";
import {ItemTexts} from "./itemKinds";
import {ITEM_PART_SHAPE} from "./itemPart";
import type {ItemPart} from "./itemPart";
import type {ItemRefusal, ItemRefusalReason} from "./itemRefusal";
import {Items} from "./items";
import {isEmptyPlace} from "./itemStack";
import type {ReadonlyItemStack} from "./itemStack";

const REQUEST_NUMBER = 250;
const ANSWER_NUMBER = 251;
const REQUESTS_PER_SECOND = 10;
const REQUESTS_AT_ONCE = 20;
const ANSWERS_PER_SECOND = 100;
const LARGEST_REQUEST_BYTES = 512;
const LARGEST_ANSWER_BYTES = 2048;
const REASONS = Object.keys(new ItemTexts()) as ItemRefusalReason[];
const MOVE_STEP = "move";
const DROP_STEP = "drop";

const SEEN_SHAPE = savedRecord({kind: SAVED_TEXT, tier: SAVED_COUNT, quality: SAVED_COUNT, id: SAVED_TEXT});
const REQUEST_SHAPE = savedRecord({
    request: SAVED_COUNT, step: savedChoice([MOVE_STEP, DROP_STEP]), from: SAVED_COUNT, place: SAVED_COUNT,
    fromPart: ITEM_PART_SHAPE, toPart: ITEM_PART_SHAPE, seen: savedOptional(SEEN_SHAPE), to: savedOptional(SAVED_COUNT), toPlace: savedOptional(SAVED_COUNT), count: savedOptional(SAVED_COUNT),
});
const ANSWER_SHAPE = savedRecord({request: SAVED_COUNT, refusal: savedOptional(savedRecord({reason: savedChoice(REASONS), text: SAVED_TEXT}))});

type ItemRequest = SavedIn<typeof REQUEST_SHAPE>;
type SeenStack = SavedIn<typeof SEEN_SHAPE>;

export const ITEM_REQUEST = engineGameMessage({number: REQUEST_NUMBER, name: "item request", shape: REQUEST_SHAPE, perSecond: REQUESTS_PER_SECOND, atOnce: REQUESTS_AT_ONCE, maxBytes: LARGEST_REQUEST_BYTES});
export const ITEM_ANSWER = engineGameMessage({number: ANSWER_NUMBER, name: "item answer", shape: ANSWER_SHAPE, perSecond: ANSWERS_PER_SECOND, maxBytes: LARGEST_ANSWER_BYTES});

export interface AskedMove {
    readonly from: Entity;
    readonly place: number;
    readonly to: Entity;
    readonly toPlace?: number;
    readonly count?: number;
    readonly fromPart?: ItemPart;
    readonly toPart?: ItemPart;
}

function seenIn(container: ItemContainer | undefined, place: number): SeenStack | undefined {
    const stack = container?.at(place);
    return stack === undefined || isEmptyPlace(stack) ? undefined : {kind: stack.kind, tier: stack.tier, quality: stack.quality, id: stack.id};
}

function isAsSeen(stack: ReadonlyItemStack, seenOrNone: SeenStack | undefined): boolean {
    return seenOrNone === undefined || stack.kind === seenOrNone.kind && stack.tier === seenOrNone.tier && stack.quality === seenOrNone.quality && stack.id === seenOrNone.id;
}

function drop(items: Items, connection: NetworkServerConnection, from: ItemContainer, {place, count}: ItemRequest): ItemRefusal | undefined {
    const stack = from.at(place), openBefore = items.openCount, to = items.dropPlace === undefined || stack.count === 0 ? undefined : items.dropPlace(connection, stack);
    if (to === undefined) return items.refusal(stack.count === 0 ? "notHere" : "cannotDrop");
    const refusal = items.move({from, place, to, count});
    if (refusal !== undefined && items.openCount > openBefore) items.discard(to);
    return refusal;
}

export function answerItemRequest(world: World, connection: NetworkServerConnection, request: ItemRequest): ItemRefusal | undefined {
    const from = usableContainerOf(world, connection, request.from, request.fromPart);
    if (isRefusal(from)) return from;
    const items = world.resources.get(Items);
    if (!isAsSeen(from.container.at(request.place), request.seen)) return items.refusal("notHere");
    if (request.step === DROP_STEP) return drop(items, connection, from.container, request);
    const to = usableContainerOf(world, connection, request.to, request.toPart);
    if (isRefusal(to)) return to;
    return items.move({from: from.container, place: request.place, to: to.container, toPlace: request.toPlace, count: request.count});
}

export function receiveItemRequests(world: World, server: NetworkServer): void {
    server.receive(ITEM_REQUEST, (request, connection) => void server.send(connection, ITEM_ANSWER, {request: request.request, refusal: answerItemRequest(world, connection, request)}));
    server.receive(CONTAINER_REQUEST, (request, connection) => void server.send(connection, ITEM_ANSWER, {request: request.request, refusal: answerContainerRequest(world, connection, request)}));
}

function ghostIdOf(world: World, entity: Entity): number | undefined {
    return world.entityManager.getComponent<NetworkId>(entity, NetworkId)?.id;
}

function send(world: World, answers: ItemAnswers, request: Omit<ItemRequest, "request">): boolean {
    const number = answers.nextRequest;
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
        return fromId !== undefined && toId !== undefined && send(world, answers, {step: MOVE_STEP, from: fromId, fromPart, place, to: toId, toPart, toPlace, count, seen: seenIn(containerOn(world, from, fromPart), place)});
    }
    const items = world.resources.tryGet(Items), fromContainer = containerOn(world, from, fromPart), toContainer = containerOn(world, to, toPart);
    if (items === undefined || fromContainer === undefined || toContainer === undefined) return false;
    answers.asked = answers.nextRequest;
    answers.take(answers.asked, items.move({from: fromContainer, place, to: toContainer, toPlace, count}));
    return true;
}

export function askToDropItems(world: World, {from, place, count, fromPart}: Omit<AskedMove, "to">): boolean {
    const fromId = ghostIdOf(world, from);
    return isOnline(world) && fromId !== undefined && send(world, world.resources.getOrCreate(ItemAnswers), {step: DROP_STEP, from: fromId, fromPart, place, to: undefined, toPart: undefined, toPlace: undefined, count, seen: seenIn(containerOn(world, from, fromPart), place)});
}
