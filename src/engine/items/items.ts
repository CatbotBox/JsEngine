import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {Entity} from "../core/entity";
import type {NetworkServerConnection} from "../network/networkServer";
import {containerAccepts, NOT_OPEN, placeAccepts, placesWithin} from "./itemContainer";
import type {ItemContainer} from "./itemContainer";
import {itemKindsOf, mostInPlace} from "./itemKinds";
import type {ItemKinds} from "./itemKinds";
import type {ItemPart} from "./itemPart";
import {itemRefusal} from "./itemRefusal";
import type {ItemRefusal} from "./itemRefusal";
import {EMPTY_PLACE, isEmptyPlace, isSameItem, itemStack, LOWEST_TIER, NO_MAKER, withCount} from "./itemStack";
import type {ItemStack, ReadonlyItemStack} from "./itemStack";
import {MemoryItemStore} from "./itemStore";
import type {ItemStore, KeptCounts, KeptStack} from "./itemStore";
import {goodOf, ItemTally} from "./itemTally";
import {weightOf} from "./wornItems";

type Places = readonly ReadonlyItemStack[];

interface OpenContainer {
    readonly key: string;
    container: ItemContainer;
    places: Places;
}

interface Undo {
    readonly places: Map<OpenContainer, Places>;
    readonly counts: Map<string, KeptCounts>;
}

export interface ItemMove {
    readonly from: ItemContainer;
    readonly place: number;
    readonly to: ItemContainer;
    readonly toPlace?: number;
    readonly count?: number;
}

export interface MadeItem {
    readonly kind: string;
    readonly count: number;
    readonly tier?: number;
    readonly quality?: number;
    readonly maker?: string;
}

export interface NeededItem {
    readonly kind: string;
    readonly count?: number;
    readonly tier?: number;
}

export interface ItemDifference {
    readonly kind: string;
    readonly tier: number;
    readonly expected: number;
    readonly found: number;
}

export type ItemUseRule = (connection: NetworkServerConnection, entity: Entity, part: ItemPart) => string | undefined;
export type ItemDropPlace = (connection: NetworkServerConnection, stack: ReadonlyItemStack) => ItemContainer | undefined;

const DEFAULT_MOST_OPEN = 4;
const NONE = 0;
const ONE = 1;
const ADDED = 1;
const TAKEN = -1;
const NOT_FOUND = -1;
const WEIGHT_ROUNDING = 1e-6;
const DONE = undefined;
const TIER_MARK = "@";
const ITEM_ID_LENGTH = 16;
const ID_CHARACTERS = "0123456789abcdefghjkmnpqrstvwxyz";
const KIND_ID = /^[\x21-\x7e]{1,100}$/;

function newItemId(): string {
    return [...crypto.getRandomValues(new Uint8Array(ITEM_ID_LENGTH))].map(byte => ID_CHARACTERS[byte % ID_CHARACTERS.length]).join("");
}

function isCount(count: number): boolean {
    return Number.isInteger(count) && count > NONE;
}

function keptStacks(places: Places): KeptStack[] {
    return places.flatMap((stack, place) => isEmptyPlace(stack) ? [] : [{place, ...stack}]);
}

function placesOfKept(stacks: readonly KeptStack[], size: number): Places {
    const places: ReadonlyItemStack[] = [];
    for (const {place, ...stack} of stacks) {
        while (places.length <= place) places.push(EMPTY_PLACE);
        places[place] = itemStack(stack);
    }
    return placesWithin(places, size);
}

export class Items extends Resource {
    public mayUse: ItemUseRule | undefined;
    public dropPlace: ItemDropPlace | undefined;
    public mostOpenForEach = DEFAULT_MOST_OPEN;
    private readonly openByKey = new Map<string, OpenContainer>();
    private readonly closed = new ItemTally();
    private readonly counts = new Map<string, KeptCounts>();
    private readonly undos: Undo[] = [];

    public constructor(private readonly kindsNow: () => ItemKinds, private readonly store: ItemStore = new MemoryItemStore()) {
        super();
        Object.freeze(EMPTY_PLACE);
        for (const key of store.keys()) this.closed.addAll(store.get(key)!, ADDED);
        for (const [good, {made, used}] of store.counts()) this.counts.set(good, {made, used});
    }

    public isOpen({key}: ItemContainer): boolean {
        return key !== NOT_OPEN && this.openByKey.has(key);
    }

    public get openCount(): number {
        return this.openByKey.size;
    }

    public get openKeys(): readonly string[] {
        return [...this.openByKey.keys()];
    }

    public get closedKeys(): readonly string[] {
        return this.store.keys().filter(key => !this.openByKey.has(key));
    }

    public open(container: ItemContainer, key: string): void {
        if (key === NOT_OPEN) throw new Error("An item container needs a key");
        this.requireNoStep("opened");
        if (container.key !== NOT_OPEN && container.key !== key) throw new Error(`The item container "${container.key}" can't be opened as "${key}" too`);
        const open = this.openByKey.get(key), kept = open === undefined ? this.store.get(key) : undefined;
        if (open !== undefined) {
            const {places} = open;
            if (open.container.key === key) this.empty(open.container);
            open.container = container;
            this.show(open, placesWithin(places, container.placeCount));
            container.key = key;
            return;
        }
        const entry: OpenContainer = {key, container, places: []}, first = kept === undefined ? container.places.filter(stack => !isEmptyPlace(stack)) : [];
        if (first.length > NONE) this.store.set(key, []);
        container.key = key;
        this.openByKey.set(key, entry);
        if (kept !== undefined) this.closed.addAll(kept, TAKEN);
        this.show(entry, placesOfKept(kept ?? [], container.placeCount));
        for (const {kind, count, tier, quality, maker} of first) {
            const refusal = this.make(container, {kind, count, tier, quality, maker});
            if (refusal !== undefined) throw new Error(`The item container "${key}" can't begin with ${count} ${kind}: ${refusal.text}`);
        }
    }

    public close(container: ItemContainer): void {
        const entry = this.entryOf(container);
        this.requireNoStep("closed");
        this.closed.addAll(entry.places, ADDED);
        this.openByKey.delete(container.key);
        this.empty(entry.container);
        this.empty(container);
    }

    public discard(container: ItemContainer): void {
        const entry = this.entryOf(container), {key} = container;
        this.requireNoStep("discarded");
        this.countAsUsed(entry.places);
        this.store.remove(key);
        this.openByKey.delete(key);
        this.empty(entry.container);
        this.empty(container);
    }

    public discardClosed(key: string): void {
        if (this.openByKey.has(key)) throw new Error(`The item container "${key}" is open; discard it with its container`);
        this.requireNoStep("discarded");
        const kept = this.store.get(key) ?? [];
        this.closed.addAll(kept, TAKEN);
        this.countAsUsed(kept);
        this.store.remove(key);
    }

    public together(run: () => ItemRefusal | undefined): ItemRefusal | undefined {
        const undo: Undo = {places: new Map(), counts: new Map()};
        let isDone = false;
        this.undos.push(undo);
        try {
            const refusal = run();
            if (refusal instanceof Promise) throw new Error("Items.together does all its steps at once; its function can't be async");
            isDone = refusal === DONE;
            return refusal;
        } finally {
            this.undos.pop();
            if (isDone) this.handUp(undo);
            else this.takeBack(undo);
        }
    }

    public make(into: ItemContainer, {kind, count, tier = LOWEST_TIER, quality = NONE, maker = NO_MAKER}: MadeItem): ItemRefusal | undefined {
        const {uses} = this.kindsNow().require(kind);
        if (!KIND_ID.test(kind)) throw new Error(`The id of the item kind "${kind}" needs 1-100 letters, digits and signs, without spaces`);
        if (!isCount(count) || !isCount(tier)) throw new Error(`${count} of the item "${kind}" of tier ${tier} can't be made`);
        return this.together(() => {
            this.count({kind, tier}, count, NONE);
            if (uses === NONE) return this.put(into, itemStack({kind, tier, quality, count, maker}));
            for (let made = NONE; made < count; made++) {
                const refusal = this.put(into, itemStack({kind, tier, quality, count: ONE, usesLeft: uses, id: newItemId(), maker}));
                if (refusal !== undefined) return this.refusal(refusal.reason, kind, count);
            }
            return DONE;
        });
    }

    public useUp(from: ItemContainer, {kind, count = ONE, tier}: NeededItem): ItemRefusal | undefined {
        if (!isCount(count)) throw new Error(`${count} of the item "${kind}" can't be used up`);
        return this.together(() => {
            const places = [...this.entryOf(from).places];
            let left = count;
            for (let place = places.length - ONE; place >= NONE && left > NONE; place--) {
                const stack = places[place];
                if (stack.kind !== kind || tier !== undefined && stack.tier !== tier) continue;
                const taken = Math.min(left, stack.count);
                places[place] = withCount(stack, stack.count - taken);
                this.count(stack, NONE, taken);
                left -= taken;
            }
            if (left > NONE) return this.refusal("notEnough", kind, count);
            this.write(from, places);
            return DONE;
        });
    }

    public useUpAt(from: ItemContainer, place: number, count: number = ONE): ItemRefusal | undefined {
        return this.together(() => {
            const stack = this.entryOf(from).places[place] ?? EMPTY_PLACE;
            if (isEmptyPlace(stack)) return this.refusal("notHere");
            if (!isCount(count) || count > stack.count) return this.refusal("notEnough", stack.kind, count);
            this.writeAt(from, place, withCount(stack, stack.count - count));
            this.count(stack, NONE, count);
            return DONE;
        });
    }

    public wear(container: ItemContainer, place: number, uses: number = ONE): ItemRefusal | undefined {
        if (!isCount(uses)) throw new Error(`A tool can't wear by ${uses} uses`);
        const stack = this.entryOf(container).places[place] ?? EMPTY_PLACE;
        if (isEmptyPlace(stack)) return this.refusal("notHere");
        if ((this.kindsNow().kindOf(stack.kind)?.uses ?? NONE) === NONE) return DONE;
        if (stack.usesLeft <= uses) return this.useUpAt(container, place);
        return this.together(() => {
            this.writeAt(container, place, itemStack({...stack, usesLeft: stack.usesLeft - uses}));
            return DONE;
        });
    }

    public repair(container: ItemContainer, place: number): ItemRefusal | undefined {
        const stack = this.entryOf(container).places[place] ?? EMPTY_PLACE;
        if (isEmptyPlace(stack)) return this.refusal("notHere");
        const uses = this.kindsNow().kindOf(stack.kind)?.uses ?? NONE;
        if (stack.usesLeft >= uses) return DONE;
        return this.together(() => {
            this.writeAt(container, place, itemStack({...stack, usesLeft: uses}));
            return DONE;
        });
    }

    public move({from, place, to, toPlace, count}: ItemMove): ItemRefusal | undefined {
        return this.together(() => {
            const stack = this.entryOf(from).places[place] ?? EMPTY_PLACE, target = toPlace === undefined ? undefined : this.entryOf(to).places[toPlace], isSame = from.key === to.key;
            if (isEmptyPlace(stack)) return this.refusal("notHere");
            const moved = count ?? stack.count;
            if (!isCount(moved) || moved > stack.count) return this.refusal("fewerThere");
            if (isSame && (toPlace === undefined || toPlace === place)) return DONE;
            if (!isSame && !containerAccepts(to, this.kindsNow().kindOf(stack.kind))) return this.refusal("doesNotFit", stack.kind, moved);
            if (toPlace !== undefined && !placeAccepts(to, toPlace, this.kindsNow().kindOf(stack.kind)) && toPlace < to.placeCount) return this.refusal("doesNotFit", stack.kind, moved);
            if (!isSame && this.isTooHeavy(to, stack.kind, moved, target !== undefined && !isSameItem(target, stack) ? target : EMPTY_PLACE)) return this.refusal("tooHeavy", stack.kind, moved);
            if (toPlace !== undefined && (target === undefined || toPlace >= to.placeCount)) return this.refusal("noRoom", stack.kind, moved);
            if (target !== undefined && !isEmptyPlace(target) && !isSameItem(target, stack)) return moved === stack.count ? this.swap(from, place, to, toPlace!) : this.refusal("noRoom", stack.kind, moved);
            this.writeAt(from, place, withCount(stack, stack.count - moved));
            return toPlace === undefined ? this.put(to, withCount(stack, moved)) : this.putAt(to, toPlace, withCount(stack, moved));
        });
    }

    public differences(): readonly ItemDifference[] {
        const open = this.tallyOfOpen();
        return [...new Set([...this.counts.keys(), ...this.closed.goods, ...open.goods])].flatMap(good => {
            const {made, used} = this.counts.get(good) ?? {made: NONE, used: NONE}, mark = good.lastIndexOf(TIER_MARK), expected = made - used, count = this.closed.of(good) + open.of(good);
            return expected === count ? [] : [{kind: good.slice(NONE, mark), tier: Number(good.slice(mark + ONE)), expected, found: count}];
        });
    }

    public copiedIds(): readonly string[] {
        const open = this.tallyOfOpen();
        return [...new Set([...this.closed.idsFoundTwice, ...open.idsFoundTwice, ...open.idsAlsoIn(this.closed)])];
    }

    public changedFromOutside(): readonly string[] {
        return [...this.openByKey].filter(([key, {container, places}]) => container.key !== key || container.places as Places !== places).map(([key]) => key);
    }

    public madeAndUsed(kind: string, tier: number = LOWEST_TIER): KeptCounts {
        return this.countsOf(goodOf({kind, tier}));
    }

    public refusal(reason: ItemRefusal["reason"], kind?: string, count?: number): ItemRefusal {
        return itemRefusal(this.kindsNow(), reason, kind, count);
    }

    private countAsUsed(stacks: readonly Pick<ReadonlyItemStack, "kind" | "tier" | "count">[]): void {
        for (const stack of stacks) {
            if (stack.count === NONE) continue;
            this.count(stack, NONE, stack.count);
            this.store.setCounts(goodOf(stack), this.countsOf(goodOf(stack)));
        }
    }

    private tallyOfOpen(): ItemTally {
        const open = new ItemTally();
        for (const {container} of this.openByKey.values()) open.addAll(container.places, ADDED);
        return open;
    }

    private countsOf(good: string): KeptCounts {
        return {...this.counts.get(good) ?? {made: NONE, used: NONE}};
    }

    private swap(from: ItemContainer, place: number, to: ItemContainer, toPlace: number): ItemRefusal | undefined {
        const stack = this.entryOf(from).places[place], other = this.entryOf(to).places[toPlace];
        if (!placeAccepts(from, place, this.kindsNow().kindOf(other.kind))) return this.refusal("doesNotFit", other.kind, other.count);
        if (from.key !== to.key && this.isTooHeavy(from, other.kind, other.count, stack)) return this.refusal("tooHeavy", other.kind, other.count);
        this.writeAt(from, place, other);
        this.writeAt(to, toPlace, stack);
        return DONE;
    }

    private put(into: ItemContainer, stack: ReadonlyItemStack): ItemRefusal | undefined {
        const kind = this.kindsNow().kindOf(stack.kind), most = mostInPlace(kind), places = [...this.entryOf(into).places];
        if (!containerAccepts(into, kind)) return this.refusal("doesNotFit", stack.kind, stack.count);
        if (this.isTooHeavy(into, stack.kind, stack.count, EMPTY_PLACE)) return this.refusal("tooHeavy", stack.kind, stack.count);
        let left = stack.count;
        const fill = (fits: (place: ReadonlyItemStack) => boolean): void => {
            for (let place = NONE; place < into.placeCount && left > NONE; place++) {
                if (!fits(places[place]) || !placeAccepts(into, place, kind)) continue;
                const before = isEmptyPlace(places[place]) ? NONE : places[place].count, added = Math.min(left, most - before);
                if (added <= NONE) continue;
                places[place] = withCount(stack, before + added);
                left -= added;
            }
        };
        fill(place => !isEmptyPlace(place) && isSameItem(place, stack));
        fill(isEmptyPlace);
        if (left > NONE) return this.refusal("noRoom", stack.kind, stack.count);
        this.write(into, places);
        return DONE;
    }

    private isTooHeavy({mostWeight, key}: ItemContainer, kind: string, count: number, leaving: ReadonlyItemStack): boolean {
        const kinds = this.kindsNow(), added = count * (kinds.kindOf(kind)?.weight ?? NONE);
        if (mostWeight === NONE || added === NONE) return false;
        const places = this.openByKey.get(key)!.places as ItemStack[];
        return weightOf({places}, kinds) - weightOf({places: [leaving]}, kinds) + added > mostWeight + WEIGHT_ROUNDING;
    }

    private putAt(into: ItemContainer, place: number, stack: ReadonlyItemStack): ItemRefusal | undefined {
        const there = this.entryOf(into).places[place], count = (isEmptyPlace(there) ? NONE : there.count) + stack.count;
        if (count > mostInPlace(this.kindsNow().kindOf(stack.kind))) return this.refusal("noRoom", stack.kind, stack.count);
        this.writeAt(into, place, withCount(stack, count));
        return DONE;
    }

    private writeAt(container: ItemContainer, place: number, stack: ReadonlyItemStack): void {
        this.write(container, this.entryOf(container).places.map((each, index) => index === place ? stack : each));
    }

    private write(container: ItemContainer, places: Places): void {
        const entry = this.entryOf(container), undo = this.undos.at(NOT_FOUND)!;
        if (!undo.places.has(entry)) undo.places.set(entry, entry.places);
        this.show(entry, Object.freeze(places));
    }

    private show(entry: OpenContainer, places: Places): void {
        entry.places = places;
        entry.container.places = places as ItemStack[];
    }

    private count(stack: Pick<ReadonlyItemStack, "kind" | "tier">, made: number, used: number): void {
        const good = goodOf(stack), count = this.countsOf(good), undo = this.undos.at(NOT_FOUND);
        if (undo !== undefined && !undo.counts.has(good)) undo.counts.set(good, count);
        this.counts.set(good, {made: count.made + made, used: count.used + used});
    }

    private handUp({places, counts}: Undo): void {
        const outer = this.undos.at(NOT_FOUND);
        if (outer === undefined) {
            for (const entry of places.keys()) this.store.set(entry.key, keptStacks(entry.places));
            for (const good of counts.keys()) this.store.setCounts(good, this.countsOf(good));
            return;
        }
        for (const [entry, before] of places) if (!outer.places.has(entry)) outer.places.set(entry, before);
        for (const [good, before] of counts) if (!outer.counts.has(good)) outer.counts.set(good, before);
    }

    private takeBack({places, counts}: Undo): void {
        for (const [entry, before] of places) this.show(entry, before);
        for (const [good, before] of counts) this.counts.set(good, before);
    }

    private entryOf({key}: ItemContainer): OpenContainer {
        const entry = this.openByKey.get(key);
        if (key === NOT_OPEN || entry === undefined) throw new Error(key === NOT_OPEN ? "This item container is not open; items change only on the server, in containers opened with Items.open" : `The item container "${key}" is closed`);
        return entry;
    }

    private requireNoStep(action: string): void {
        if (this.undos.length > NONE) throw new Error(`An item container can't be ${action} in the middle of a step`);
    }

    private empty(container: ItemContainer): void {
        container.key = NOT_OPEN;
        container.places = [];
    }
}

export function openItems(world: World, store?: ItemStore): Items {
    return world.resources.tryGet(Items) ?? world.resources.insert(new Items(() => itemKindsOf(world), store));
}
