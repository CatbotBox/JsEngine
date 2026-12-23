import type {World} from "../../../src/engine/core";
import {ShopConfig, ShopPeople, ShopState, Wince} from "../../../demo/shopkeeper/generated/config";
import type {GoodsCount, Upgrade, VisitForm} from "../../../demo/shopkeeper/generated/config";
import {CustomerMood} from "../../../demo/shopkeeper/scripts/components";
import {difficultyOf} from "../../../demo/shopkeeper/scripts/runOptions";
import {countOf, listPriceOf, missingGoodsOf, stockOf, supplierCostOf} from "../../../demo/shopkeeper/scripts/goods";
import {sellsGoods} from "../../../demo/shopkeeper/scripts/visitForms";
import {hasRoomFor} from "../../../demo/shopkeeper/scripts/visitRolling";
import {customersPerDayOf, highestPriceFactorOf, restockCostOf, usualRestockCostOf} from "../../../demo/shopkeeper/scripts/shopEvents";
import {rentDueOn} from "../../../demo/shopkeeper/scripts/shopRules";
import {availableUpgradesOf, isItemUnlocked, shelfCapacityOf, unlockedItemsOf} from "../../../demo/shopkeeper/scripts/shopUpgrades";

const NEXT_DAY = 1;

export interface ItemView {
    readonly item: number;
    readonly name: string;
    readonly listPrice: number;
    readonly restockCost: number;
    readonly usualRestockCost: number;
    readonly stock: number;
    readonly inDemand: boolean;
    readonly isShort: boolean;
}

export interface CustomerView {
    readonly form: VisitForm;
    readonly goods: readonly Readonly<GoodsCount>[];
    readonly missing: readonly Readonly<GoodsCount>[];
    readonly need: number;
    readonly listGold: number;
    readonly usualCostGold: number;
    readonly offer: number;
    readonly patience: number;
    readonly startingPatience: number;
    readonly kind: number;
    readonly regular: number;
    readonly manner: number;
    readonly temper: number;
    readonly words: string;
    readonly heardClose: boolean | undefined;
    readonly heardWince: boolean;
    readonly looked: boolean;
    readonly hasRoom: boolean;
}

export interface UnlockedItemView {
    readonly restockCost: number;
    readonly listPrice: number;
}

export interface UpgradeView {
    readonly index: number;
    readonly upgrade: Upgrade;
    readonly unlocks: readonly UnlockedItemView[];
    readonly newVisitors: number;
}

export class ShopView {
    private readonly config: ShopConfig;
    private readonly state: ShopState;

    public constructor(private readonly world: World) {
        this.config = world.resources.get(ShopConfig);
        this.state = world.resources.get(ShopState);
    }

    public get gold(): number {
        return this.state.gold;
    }

    public get rentTonight(): number {
        return rentDueOn(difficultyOf(this.world), this.state.day);
    }

    public get rentTomorrow(): number {
        return rentDueOn(difficultyOf(this.world), this.state.day + NEXT_DAY);
    }

    public get deedGold(): number {
        return difficultyOf(this.world).deedGold;
    }

    public get customersToday(): number {
        return customersPerDayOf(this.config, this.state);
    }

    public get customersLeftToday(): number {
        return this.customersToday - this.state.customersServed;
    }

    public get shelfCapacity(): number {
        return shelfCapacityOf(this.config, this.state);
    }

    public items(): ItemView[] {
        return unlockedItemsOf(this.config, this.state).map(item => this.item(item));
    }

    public everyItem(): ItemView[] {
        return this.config.items.map((_, item) => this.item(item));
    }

    public isUnlocked(item: number): boolean {
        return isItemUnlocked(this.config, this.state, item);
    }

    public item(item: number): ItemView {
        const {config, state} = this;
        return {
            item, name: config.items[item].name, listPrice: config.items[item].price, restockCost: restockCostOf(config, state, item), usualRestockCost: usualRestockCostOf(config, state, item), stock: stockOf(state, item),
            inDemand: item === state.demandItem, isShort: item === state.shortageItem,
        };
    }

    public customer(mood: CustomerMood = CustomerMood.None): CustomerView {
        const {config, state} = this, visit = state.customer?.visit;
        if (visit === undefined) throw new Error("no customer is in the shop");
        const {form, goods, need, offer, patience, startingPatience, kind, regular, manner, temper, words, looked} = visit;
        const heardClose = mood === CustomerMood.Close ? true : mood === CustomerMood.Steep ? false : undefined;
        return {
            form, goods, need, offer, patience, startingPatience, kind, regular, manner, temper, words, looked, heardClose, heardWince: visit.wince === Wince.Shown,
            missing: sellsGoods(visit) ? missingGoodsOf(state, goods) : [], listGold: listPriceOf(config, goods), usualCostGold: supplierCostOf(config, goods), hasRoom: hasRoomFor(config, state, goods),
        };
    }

    public suitableItem(need: number): number | undefined {
        const {good, fair} = this.world.resources.get(ShopPeople).advice.needs[need], onShelf = this.everyItem().filter(({stock}) => stock > 0);
        return [...good, ...fair].map(name => onShelf.find(item => item.name === name)?.item).find(item => item !== undefined);
    }

    public trustOf(regular: number): number {
        return this.state.regulars[regular].trust;
    }

    public unitsDueToday(item: number): number {
        return this.state.orders.filter(({dueDay}) => dueDay <= this.state.day).reduce((units, {goods}) => units + countOf(goods, item), 0);
    }

    public factorsOf(item: number): number {
        return highestPriceFactorOf(this.config, this.state, item);
    }

    public offeredUpgrades(): UpgradeView[] {
        return availableUpgradesOf(this.config, this.state).map(index => {
            const upgrade = this.config.upgrades[index];
            const unlocks = this.config.items.filter(item => item.requires === upgrade.name).map(item => ({restockCost: item.cost, listPrice: item.price}));
            const newVisitors = this.config.customerKinds.filter(kind => kind.requires === upgrade.name).length;
            return {index, upgrade, unlocks, newVisitors};
        });
    }
}
