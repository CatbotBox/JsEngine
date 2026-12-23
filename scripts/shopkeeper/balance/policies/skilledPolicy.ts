import type {CustomerView, ItemView, ShopView, UpgradeView} from "../shopView";
import {VisitForm} from "../../../../demo/shopkeeper/generated/config";
import {bestInvestment, cheapestAffordable} from "./investment";
import {SalesLog} from "./salesLog";
import {ACCEPT, askFor, REFUSE, suggest} from "./shopPolicy";
import type {Answer, ShopPolicy} from "./shopPolicy";

const LAST_TRY = 1;
const SAFE_ASK_FACTOR = 1.1;
const FIRST_ASK_FACTOR = 1.6;
const SAFE_RAISE_FACTOR = 0.8;
const USUAL_STOCK = 1;
const DEMAND_STOCK = 2;
const NO_STOCK = 0;
const DEED_IN_SIGHT_FRACTION = 0.8;
const NO_OFFER = 0;
const NONE = 0;

function goldFor(view: ShopView, goods: CustomerView["goods"], cost: "restockCost" | "usualRestockCost"): number {
    return goods.reduce((gold, {item, count}) => gold + view.item(item)[cost] * count, NONE);
}

export const Investing = {
    BuysUpgrades: "buysUpgrades",
    OnlySaves: "onlySaves",
    BuysEverything: "buysEverything",
} as const;

export type Investing = typeof Investing[keyof typeof Investing];

function wantedStockOf(item: ItemView, view: ShopView): number {
    const deedInSight = view.gold >= view.deedGold * DEED_IN_SIGHT_FRACTION, likelyWantedToday = view.customersLeftToday >= view.items().length;
    if ((item.isShort || deedInSight) && !likelyWantedToday) return NO_STOCK;
    return Math.min(view.shelfCapacity, item.inDemand ? DEMAND_STOCK : USUAL_STOCK);
}

export class SkilledPolicy implements ShopPolicy {
    protected readonly log = new SalesLog();
    private lastOffer = NO_OFFER;

    public constructor(private readonly investing: Investing) {
    }

    public itemToRestock(view: ShopView): number | undefined {
        const missing = view.items().filter(item => item.stock < Math.max(wantedStockOf(item, view), Math.min(view.shelfCapacity, view.unitsDueToday(item.item))) && view.gold - item.restockCost >= view.rentTonight);
        missing.sort((left, right) => left.stock - right.stock || left.restockCost - right.restockCost);
        return missing[0]?.item;
    }

    public restocksForCustomer(view: ShopView, {missing, goods, offer, form}: CustomerView): boolean {
        const rushGold = goldFor(view, missing, "restockCost"), keptGold = goldFor(view, goods, "restockCost") - rushGold;
        const expectedPrice = form === VisitForm.Collect ? Number.POSITIVE_INFINITY : offer * this.log.raiseOverFirstOffer(SAFE_ASK_FACTOR);
        if (view.gold < rushGold || expectedPrice < rushGold + keptGold || missing.some(({item}) => !view.isUnlocked(item))) return false;
        this.log.payRush(rushGold - goldFor(view, missing, "usualRestockCost"));
        return true;
    }

    public meetCustomer(view: ShopView, customer: CustomerView): void {
        this.lastOffer = NO_OFFER;
        this.log.meet(customer);
    }

    public answer(view: ShopView, customer: CustomerView): Answer {
        switch (customer.form) {
            case VisitForm.Seller:
                return customer.hasRoom && customer.offer <= customer.usualCostGold && view.gold - customer.offer >= view.rentTonight ? ACCEPT : REFUSE;
            case VisitForm.Order:
                return REFUSE;
            case VisitForm.Collect:
                return customer.missing.length === NONE ? ACCEPT : REFUSE;
            case VisitForm.Advice:
                return customer.goods.length === NONE ? this.advise(view, customer) : this.haggle(view, customer);
            default:
                return this.haggle(view, customer);
        }
    }

    protected advise(view: ShopView, {need}: CustomerView): Answer {
        const item = view.suitableItem(need);
        return item === undefined ? REFUSE : suggest(item);
    }

    protected haggle(view: ShopView, customer: CustomerView): Answer {
        const {offer, patience} = customer, raise = offer - this.lastOffer, firstAnswer = this.lastOffer === NO_OFFER;
        this.lastOffer = offer;
        const ask = firstAnswer ? Math.floor(offer * (patience === LAST_TRY ? SAFE_ASK_FACTOR : FIRST_ASK_FACTOR)) : offer + Math.floor(patience === LAST_TRY ? raise * SAFE_RAISE_FACTOR : raise);
        if (Math.max(ask, offer) < goldFor(view, customer.goods, "restockCost")) return REFUSE;
        return ask > offer ? askFor(ask) : ACCEPT;
    }

    public seeSale(view: ShopView, customer: CustomerView, priceGold: number): void {
        this.log.sell(customer, goldFor(view, customer.goods, "restockCost"), priceGold);
    }

    public upgradeToBuy(view: ShopView, offered: readonly UpgradeView[]): number | undefined {
        switch (this.investing) {
            case Investing.OnlySaves:
                return undefined;
            case Investing.BuysEverything:
                return bestInvestment(view, this.log, offered) ?? cheapestAffordable(view, offered);
            default:
                return bestInvestment(view, this.log, offered);
        }
    }
}
