import type {CustomerView, ItemView, ShopView, UpgradeView} from "../shopView";
import {bestInvestment, cheapestAffordable} from "./investment";
import {SalesLog} from "./salesLog";
import {ACCEPT, askFor, REFUSE} from "./shopPolicy";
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
    private readonly log = new SalesLog();
    private lastOffer = NO_OFFER;

    public constructor(private readonly investing: Investing) {
    }

    public itemToRestock(view: ShopView): number | undefined {
        const missing = view.items().filter(item => item.stock < wantedStockOf(item, view) && view.gold - item.restockCost >= view.rentTonight);
        missing.sort((left, right) => left.stock - right.stock || left.restockCost - right.restockCost);
        return missing[0]?.item;
    }

    public restocksForCustomer(view: ShopView, customer: CustomerView): boolean {
        const {restockCost, usualRestockCost} = view.item(customer.item), expectedPrice = customer.offer * this.log.raiseOverFirstOffer(SAFE_ASK_FACTOR);
        if (view.gold < restockCost || expectedPrice < restockCost) return false;
        this.log.payRush(restockCost - usualRestockCost);
        return true;
    }

    public meetCustomer(view: ShopView, customer: CustomerView): void {
        this.lastOffer = NO_OFFER;
        this.log.meet(customer);
    }

    public answer(view: ShopView, customer: CustomerView): Answer {
        const {offer, patience} = customer, raise = offer - this.lastOffer, firstAnswer = this.lastOffer === NO_OFFER;
        this.lastOffer = offer;
        const ask = firstAnswer ? Math.floor(offer * (patience === LAST_TRY ? SAFE_ASK_FACTOR : FIRST_ASK_FACTOR)) : offer + Math.floor(patience === LAST_TRY ? raise * SAFE_RAISE_FACTOR : raise);
        if (Math.max(ask, offer) < view.item(customer.item).restockCost) return REFUSE;
        return ask > offer ? askFor(ask) : ACCEPT;
    }

    public seeSale(view: ShopView, item: number, priceGold: number): void {
        this.log.sell(view.item(item), priceGold);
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
