import type {World} from "../../../src/engine/core";
import {ShopConfig, ShopPeople, ShopPhase, ShopState, SpecialKind, VisitForm, Wince} from "../../../demo/shopkeeper/generated/resources";
import type {GoodsCount, Upgrade} from "../../../demo/shopkeeper/generated/resources";
import {CustomerMood} from "../../../demo/shopkeeper/scripts/components";
import {difficultyOf} from "../../../demo/shopkeeper/scripts/runOptions";
import {countOf, listPriceOf, missingGoodsOf, stockOf, supplierCostOf} from "../../../demo/shopkeeper/scripts/goods";
import {sellsGoods} from "../../../demo/shopkeeper/scripts/visitForms";
import {hasRoomFor} from "../../../demo/shopkeeper/scripts/visitRolling";
import {marketCostOf, marketPriceOf, restockCostOf, usualCostOf} from "../../../demo/shopkeeper/scripts/market";
import type {MarketPrice} from "../../../demo/shopkeeper/scripts/market";
import {customersPerDayOf, highestPriceFactorOf} from "../../../demo/shopkeeper/scripts/shopEvents";
import {specialAnswersOf} from "../../../demo/shopkeeper/scripts/specialDeals";
import {isInspectorBack, specialKindOf, specialToday} from "../../../demo/shopkeeper/scripts/specialDays";
import {rentDueOn} from "../../../demo/shopkeeper/scripts/shopRules";
import {crowdLooksFor, fairCrowdOn, largestLotsOf, lastYearGoldOf, mostInLotOf} from "../../../demo/shopkeeper/scripts/townFair";
import type {GoldRange} from "../../../demo/shopkeeper/scripts/townFair";
import {availableUpgradesOf, isItemUnlocked, shelfCapacityOf, unlockedItemsOf} from "../../../demo/shopkeeper/scripts/shopUpgrades";

const NONE = 0;
const NEXT_DAY = 1;

export interface ItemView {
    readonly item: number;
    readonly name: string;
    readonly listPrice: number;
    readonly restockCost: number;
    readonly marketCost: number;
    readonly marketPrice: MarketPrice;
    readonly usualRestockCost: number;
    readonly stock: number;
    readonly inDemand: boolean;
    readonly lotUnits: number;
}

export interface SpecialVisitorView {
    readonly kind: SpecialKind | undefined;
    readonly canTake: boolean;
    readonly canRefuse: boolean;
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
    readonly special: SpecialVisitorView | undefined;
}

export interface UnlockedItemView {
    readonly item: number;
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
    private readonly people: ShopPeople;

    public constructor(private readonly world: World) {
        this.config = world.resources.get(ShopConfig);
        this.state = world.resources.get(ShopState);
        this.people = world.resources.get(ShopPeople);
    }

    public get day(): number {
        return this.state.day;
    }

    public get sendsToFair(): boolean {
        return this.isMorning && fairCrowdOn(this.people, this.state, this.day) !== undefined;
    }

    public largestLots(): GoodsCount[] {
        return largestLotsOf(this.config, this.people, this.state);
    }

    public mostInLot(item: number, units: number): number {
        return mostInLotOf(this.config, this.people, item, units);
    }

    public fairCrowdLooksFor(item: number, day: number): boolean {
        const crowd = fairCrowdOn(this.people, this.state, day);
        return crowd !== undefined && crowdLooksFor(this.config, crowd, item);
    }

    public fairDaysAhead(): number[] {
        return this.people.fair.crowds.map((_, index) => this.people.fair.firstDay + index).filter(day => day > this.day && fairCrowdOn(this.people, this.state, day) !== undefined);
    }

    public lastYearGold(goods: Readonly<GoodsCount>, day: number): GoldRange {
        const range = lastYearGoldOf(this.config, this.people, this.state, day, goods);
        if (range === undefined) throw new Error(`no crowd is known for day ${day}`);
        return range;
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
        return customersPerDayOf(this.config, this.people, this.state);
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
            item, name: config.items[item].name, listPrice: config.items[item].price, restockCost: restockCostOf(config, state, item), marketCost: marketCostOf(config, state, item), marketPrice: marketPriceOf(config, state, item), usualRestockCost: usualCostOf(config, item), stock: stockOf(state, item),
            inDemand: !this.isMorning && item === state.demandItem, lotUnits: this.isMorning && state.fair.lot?.item === item ? state.fair.lot.count : NONE,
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
            special: form === VisitForm.Special ? {kind: specialKindOf(this.people, visit.special), ...specialAnswersOf(config, this.people, state, visit)} : undefined,
        };
    }

    public suitableItem(need: number): number | undefined {
        const {good, fair} = this.people.advice.needs[need], onShelf = this.everyItem().filter(({stock}) => stock > 0);
        return [...good, ...fair].map(name => onShelf.find(item => item.name === name)?.item).find(item => item !== undefined);
    }

    public trustOf(regular: number): number {
        return this.state.regulars[regular].trust;
    }

    public get isMorning(): boolean {
        return this.state.phase === ShopPhase.Morning;
    }

    public get rumouredItem(): number {
        return this.isMorning ? this.state.rumour.demandItem : this.state.demandItem;
    }

    public get rivalFraction(): number {
        return this.state.special.rivalFraction;
    }

    public get unitsInspected(): number {
        const {specials} = this.people, today = specialToday(this.people, this.state);
        if (today?.kind !== SpecialKind.Inspector || today.comesAfter < this.state.customersServed) return NONE;
        return isInspectorBack(this.state) ? specials.inspector.unitsLater : specials.inspector.unitsAtFirst;
    }

    public unitsDueBy(item: number, daysAhead: number): number {
        return this.state.orders.filter(({dueDay}) => dueDay <= this.state.day + daysAhead).reduce((units, {goods}) => units + countOf(goods, item), 0);
    }

    public factorsOf(item: number): number {
        return highestPriceFactorOf(this.config, this.state, item);
    }

    public offeredUpgrades(): UpgradeView[] {
        return availableUpgradesOf(this.config, this.state).map(index => {
            const upgrade = this.config.upgrades[index];
            const unlocks = this.config.items.flatMap(({requires, cost, price}, item) => requires === upgrade.name ? [{item, restockCost: cost, listPrice: price}] : []);
            const newVisitors = this.config.customerKinds.filter(kind => kind.requires === upgrade.name).length;
            return {index, upgrade, unlocks, newVisitors};
        });
    }
}
