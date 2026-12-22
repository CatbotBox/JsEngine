import type {World} from "../../../src/engine/core";
import {ShopConfig, ShopState} from "../../../demo/shopkeeper/generated/config";
import type {Upgrade} from "../../../demo/shopkeeper/generated/config";
import type {Customer} from "../../../demo/shopkeeper/scripts/components";
import {difficultyOf} from "../../../demo/shopkeeper/scripts/runOptions";
import {customersPerDayOf, restockCostOf, usualRestockCostOf} from "../../../demo/shopkeeper/scripts/shopEvents";
import {rentDueOn, stockOf} from "../../../demo/shopkeeper/scripts/shopRules";
import {availableUpgradesOf, shelfCapacityOf, unlockedItemsOf} from "../../../demo/shopkeeper/scripts/shopUpgrades";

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
    readonly item: number;
    readonly offer: number;
    readonly patience: number;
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

    public item(item: number): ItemView {
        const {config, state} = this;
        return {
            item, name: config.items[item].name, listPrice: config.items[item].price, restockCost: restockCostOf(config, state, item), usualRestockCost: usualRestockCostOf(config, state, item), stock: stockOf(state, item),
            inDemand: item === state.demandItem, isShort: item === state.shortageItem,
        };
    }

    public customer({item, offer, patience}: Customer): CustomerView {
        return {item, offer, patience};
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
