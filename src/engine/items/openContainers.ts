import type {Entity} from "../core/entity";
import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {NetworkClient, NetworkClientState} from "../network/networkClient";
import {NetworkId} from "../network/networkId";
import {ReceivedPrivateState} from "../network/receivedPrivateState";
import {CONTAINER_REQUEST, ContainerWish} from "./containerRequests";
import {containerOn} from "./itemAccess";
import type {ItemContainer} from "./itemContainer";
import {ItemAnswers} from "./itemAnswers";
import {componentOfPart, ItemPart} from "./itemPart";
import type {ItemRefusal} from "./itemRefusal";
import {Items} from "./items";

const NO_GHOST = -1;
const LOCAL = true;
const ON_SERVER = false;

interface OpenedContainer {
    readonly entity: Entity;
    readonly ghostId: number;
    readonly isLocal: boolean;
    readonly part: ItemPart;
    readonly request: number;
    readonly isAllowed: boolean;
}

export interface ContainerEnd {
    readonly entity: Entity;
    readonly part: ItemPart;
    readonly textOrNone: string | undefined;
}

export class OpenContainers extends Resource {
    public lastEnd: ContainerEnd | undefined;
    private opened: readonly OpenedContainer[] = [];

    public get all(): readonly Pick<OpenedContainer, "entity" | "part">[] {
        return this.opened;
    }

    public find(entity: Entity, part: ItemPart): OpenedContainer | undefined {
        return this.opened.find(each => each.entity === entity && each.part === part);
    }

    public add(opened: OpenedContainer): void {
        this.remove(opened.entity, opened.part);
        this.opened = [...this.opened, opened];
        this.lastEnd = undefined;
    }

    public remove(entity: Entity, part: ItemPart): void {
        this.opened = this.opened.filter(each => each.entity !== entity || each.part !== part);
    }

    public takeAnswer(request: number, refusal: ItemRefusal | undefined): void {
        const asked = this.opened.find(each => each.request === request && !each.isAllowed);
        if (asked === undefined) return;
        if (refusal === undefined) this.opened = this.opened.map(each => each === asked ? {...each, isAllowed: true} : each);
        else this.end(asked, refusal.text);
    }

    public takeEnd(ghostId: number, part: ItemPart, text: string | undefined): void {
        const ended = this.opened.find(each => each.ghostId === ghostId && each.part === part && each.isAllowed);
        if (ended !== undefined) this.end(ended, text);
    }

    public keepOnly(isThere: (opened: Pick<OpenedContainer, "entity" | "isLocal">) => boolean): void {
        for (const each of this.opened) if (!isThere(each)) this.end(each, undefined);
    }

    private end({entity, part}: OpenedContainer, textOrNone: string | undefined): void {
        this.remove(entity, part);
        this.lastEnd = {entity, part, textOrNone};
    }
}

export function openContainersOf(world: World): OpenContainers {
    return world.resources.getOrCreate(OpenContainers);
}

function ghostIdOf(world: World, entity: Entity): number | undefined {
    return world.entityManager.getComponent<NetworkId>(entity, NetworkId)?.id;
}

function isConnected(world: World): boolean {
    return world.resources.tryGet(NetworkClient)?.state === NetworkClientState.Connected;
}

export function askToOpenContainer(world: World, at: Entity, part: ItemPart = ItemPart.Bag): boolean {
    const opened = openContainersOf(world), answers = world.resources.getOrCreate(ItemAnswers);
    if (!isConnected(world)) {
        const container = containerOn(world, at, part);
        if (container === undefined || world.resources.tryGet(Items)?.isOpen(container) !== true) return false;
        opened.add({entity: at, ghostId: NO_GHOST, isLocal: LOCAL, part, request: answers.nextRequest, isAllowed: true});
        return true;
    }
    const ghostId = ghostIdOf(world, at), request = answers.nextRequest;
    if (ghostId === undefined || !world.resources.get(NetworkClient).send(CONTAINER_REQUEST, {request, wish: ContainerWish.Open, at: ghostId, part})) return false;
    answers.asked = request;
    opened.add({entity: at, ghostId, isLocal: ON_SERVER, part, request, isAllowed: false});
    return true;
}

export function askToCloseContainer(world: World, at: Entity, part: ItemPart = ItemPart.Bag): boolean {
    const opened = openContainersOf(world), known = opened.find(at, part);
    if (known === undefined) return true;
    if (isConnected(world) && !known.isLocal) {
        const answers = world.resources.getOrCreate(ItemAnswers), request = answers.nextRequest;
        if (!world.resources.get(NetworkClient).send(CONTAINER_REQUEST, {request, wish: ContainerWish.Close, at: known.ghostId, part})) return false;
        answers.asked = request;
    }
    opened.remove(at, part);
    return true;
}

export function openedContainer(world: World, at: Entity, part: ItemPart = ItemPart.Bag): ItemContainer | undefined {
    const known = openContainersOf(world).find(at, part);
    if (known?.isAllowed !== true || !world.entityManager.exists(at)) return undefined;
    if (!known.isLocal && !world.resources.getOrCreate(ReceivedPrivateState).has(known.ghostId, componentOfPart(part))) return undefined;
    return containerOn(world, at, part);
}
