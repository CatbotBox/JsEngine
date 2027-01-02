import {NetworkRoles, System} from "../../src/engine/core";
import type {Entity, SystemCtor} from "../../src/engine/core";
import {ItemContainer, ItemKind, ItemKinds, openItems} from "../../src/engine/items";
import {MS_PER_SECOND, Random} from "../../src/engine/math";
import {NetworkServer, PrivateViewers} from "../../src/engine/network";

const SEED = 41;
const BAG_PLACES = 12;
const MOST_MADE = 5;
const SHARED_STEPS_PER_SECOND = 20;
const USES_OF_PICK = 50;
const ORE = "ore";
const PICK = "pick";
const BAG_ROWS = {write: {bag: ItemContainer}};

function kind(fields: Partial<ItemKind>): ItemKind {
    return Object.assign(new ItemKind(), fields);
}

export function loadItemKinds(): ItemKinds {
    return Object.assign(new ItemKinds(), {kinds: [
        kind({id: ORE, name: "ore", mostInPlace: 20, weight: 1}),
        kind({id: PICK, name: "pick", uses: USES_OF_PICK, weight: 2}),
    ]});
}

export function loadBag(): ItemContainer {
    return Object.assign(new ItemContainer(), {size: BAG_PLACES});
}

export function itemStepSystem(stepsPerPlayerPerSecond: number): SystemCtor<System> {
    return class ItemStepSystem extends System {
        private readonly bags = this.createEntityQuery([ItemContainer]);
        private readonly random = new Random(SEED);
        private opened = 0;
        private due = 0;

        public override networkRoles(): NetworkRoles {
            return NetworkRoles.Server;
        }

        public onUpdate(): void {
            const items = openItems(this.world), bags: ItemContainer[] = [];
            this.bags.stream(BAG_ROWS).forEach(({bag}) => {
                if (!items.isOpen(bag)) items.open(bag, `bag/${this.opened++}`);
                bags.push(bag);
            });
            this.due += bags.length * stepsPerPlayerPerSecond * this.world.time.deltaTimeMs / MS_PER_SECOND;
            for (; this.due >= 1; this.due--) {
                const {random} = this, bag = bags[random.indexBelow(bags.length)], place = random.indexBelow(BAG_PLACES);
                const refusal = random.indexBelow(2) === 0 ? items.make(bag, {kind: ORE, count: 1 + random.indexBelow(MOST_MADE)}) : items.move({from: bag, place, to: bag, toPlace: random.indexBelow(BAG_PLACES)});
                if (refusal !== undefined) items.useUpAt(bag, place);
            }
        }
    };
}

export function sharedChestSystem(chest: Entity, places: number): SystemCtor<System> {
    return class SharedChestSystem extends System {
        private readonly random = new Random(SEED);
        private containerOrNone: ItemContainer | undefined;
        private due = 0;

        public override networkRoles(): NetworkRoles {
            return NetworkRoles.Server;
        }

        protected override onCreate(): void {
            this.requireResourceForUpdate(NetworkServer);
        }

        public onUpdate(): void {
            if (!this.entityManager.exists(chest)) return;
            const items = openItems(this.world), container = this.containerOrNone ?? this.filled();
            items.mayUse = () => undefined;
            for (const connection of this.world.resources.get(NetworkServer).connections) this.world.resources.getOrCreate(PrivateViewers).show(connection, chest, ItemContainer);
            this.due += SHARED_STEPS_PER_SECOND * this.world.time.deltaTimeMs / MS_PER_SECOND;
            for (; this.due >= 1; this.due--) {
                const place = this.random.indexBelow(places);
                items.wear(container, place);
                if (container.at(place).count === 0) items.make(container, {kind: PICK, count: 1});
            }
        }

        private filled(): ItemContainer {
            const items = openItems(this.world), container = this.entityManager.addComponent(chest, Object.assign(new ItemContainer(), {size: places})) as ItemContainer;
            items.open(container, "shared");
            items.make(container, {kind: PICK, count: places, maker: "somebody"});
            this.containerOrNone = container;
            return container;
        }
    };
}
