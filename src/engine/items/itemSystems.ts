import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {Unchanged} from "../core/entityQueryStream";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {NetworkClient, NetworkClientState} from "../network/networkClient";
import {NetworkServer} from "../network/networkServer";
import {NetworkClientSystem, NetworkServerSystem} from "../network/networkSystems";
import {PrivateSendSystem} from "../network/privateSystems";
import {ItemContainer, WornItems} from "./itemContainer";
import {itemKindsOf, NO_KIND_INDEX} from "./itemKinds";
import {CONTAINER_END, endViewsWithoutRight} from "./containerRequests";
import {ItemAnswers} from "./itemAnswers";
import {ItemPart} from "./itemPart";
import {ITEM_ANSWER, receiveItemRequests} from "./itemRequests";
import {Items} from "./items";
import {openContainersOf} from "./openContainers";
import {isEmptyPlace} from "./itemStack";
import {SHOWN_PLACES, ShownItem, ShownWornItems} from "./shownItem";

export const ITEM_CHECK_INTERVAL_MS = 10_000;

const REPEATED_ALARM_MS = 60_000;
const NEVER = Number.NEGATIVE_INFINITY;
const NO_ALARM = "";
const NO_SESSION = 0;
const SHOWN_ROWS = {read: {container: ItemContainer}, write: {shown: ShownItem}};
const SHOWN_WORN_ROWS = {read: {worn: WornItems}, write: {shown: ShownWornItems}};
const LIST_GAP = ", ";

export class ItemRequestSystem extends System {
    private receiving: NetworkServer | undefined;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [NetworkServerSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
    }

    public onUpdate(): void {
        const server = this.world.resources.get(NetworkServer);
        if (server === this.receiving) return;
        this.receiving = server;
        receiveItemRequests(this.world, server);
    }
}

export class ItemAnswerSystem extends System {
    private receiving: NetworkClient | undefined;
    private session = NO_SESSION;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [NetworkClientSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    public onUpdate(): void {
        const client = this.world.resources.get(NetworkClient), opened = openContainersOf(this.world), isSameSession = client.session === this.session && client.state === NetworkClientState.Connected;
        opened.keepOnly(({entity, isLocal}) => (isLocal || isSameSession) && this.world.entityManager.exists(entity));
        this.session = client.session;
        if (client === this.receiving) return;
        this.receiving = client;
        client.receive(ITEM_ANSWER, ({request, refusal}) => {
            this.world.resources.getOrCreate(ItemAnswers).take(request, refusal);
            opened.takeAnswer(request, refusal);
        });
        client.receive(CONTAINER_END, ({at, part = ItemPart.Bag, text}) => opened.takeEnd(at, part, text));
    }
}

export class ItemViewSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [NetworkServerSystem];
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [PrivateSendSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
    }

    public onUpdate(): void {
        endViewsWithoutRight(this.world, this.world.resources.get(NetworkServer));
    }
}

export class ShownItemSystem extends System {
    private readonly shown = this.createEntityQuery([ItemContainer, ShownItem]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this.shown);
    }

    public onUpdate(): void {
        const kinds = itemKindsOf(this.world);
        this.shown.stream(SHOWN_ROWS).consume(({container, shown}) => {
            const stack = container.places.find(place => !isEmptyPlace(place)), kindIndex = kinds.indexOf(stack?.kind ?? ""), count = stack?.count ?? 0;
            if (shown.kindIndex === kindIndex && shown.count === count) return Unchanged;
            shown.kindIndex = kindIndex;
            shown.count = count;
            return undefined;
        });
    }
}

export class ShownWornItemsSystem extends System {
    private readonly shown = this.createEntityQuery([WornItems, ShownWornItems]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this.shown);
    }

    public onUpdate(): void {
        const kinds = itemKindsOf(this.world);
        this.shown.stream(SHOWN_WORN_ROWS).consume(({worn, shown}) => {
            let hasChanged = false;
            for (let place = 0; place < SHOWN_PLACES.length; place++) {
                const stack = worn.places[place], kindIndex = stack === undefined || isEmptyPlace(stack) ? NO_KIND_INDEX : kinds.indexOf(stack.kind);
                if (shown[SHOWN_PLACES[place]] === kindIndex) continue;
                shown[SHOWN_PLACES[place]] = kindIndex;
                hasChanged = true;
            }
            return hasChanged ? undefined : Unchanged;
        });
    }
}

export class ItemCheckSystem extends System {
    private checkedAtMs = NEVER;
    private alarmedAtMs = NEVER;
    private alarm = NO_ALARM;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(Items);
    }

    public onUpdate(): void {
        const nowMs = this.world.platform.now();
        if (nowMs - this.checkedAtMs < ITEM_CHECK_INTERVAL_MS) return;
        this.checkedAtMs = nowMs;
        const items = this.world.resources.get(Items), alarm = alarmOf(items);
        if (alarm === this.alarm && (alarm === NO_ALARM || nowMs - this.alarmedAtMs < REPEATED_ALARM_MS)) return;
        if (alarm !== NO_ALARM) console.error(alarm);
        else console.log("The items add up again.");
        this.alarm = alarm;
        this.alarmedAtMs = nowMs;
    }
}

export function alarmOf(items: Items): string {
    const differences = items.differences().map(({kind, tier, expected, found}) => `${found} ${kind} of tier ${tier} exist instead of ${expected}`), copies = items.copiedIds(), outside = items.changedFromOutside();
    if (differences.length === 0 && copies.length === 0 && outside.length === 0) return NO_ALARM;
    const twice = copies.length === 0 ? "" : ` These single things exist more than once: ${copies.join(LIST_GAP)}.`, where = outside.length === 0 ? "" : ` These containers were changed without Items: ${outside.join(LIST_GAP)}.`;
    return `THE ITEMS DON'T ADD UP: ${differences.join(LIST_GAP) || "the sums are right"}.${twice}${where} What was made minus what was used must be what exists; otherwise items were copied or lost.`;
}

export const ITEM_SYSTEMS: readonly SystemCtor<System>[] = [ItemRequestSystem, ItemViewSystem, ItemAnswerSystem, ShownItemSystem, ShownWornItemsSystem, ItemCheckSystem];
