import type {ShopView, UpgradeView} from "../shopView";
import type {SalesLog} from "./salesLog";

const EXTRA_TRY_PRICE_FRACTION = 0.3;
const WORTHWHILE_RETURN = 1.25;
const NEW_ITEM = 1;
const NEW_VISITOR_SHARE = 0.15;
const NEW_VISITOR_EXTRA_PRICE_FRACTION = 0.5;
const LOT_UNITS_PER_SHELF_SPACE = 0.5;
const LOT_SHARE = 0.2;
const NOTHING = 0;

interface Prospect {
    readonly index: number;
    readonly cost: number;
    readonly goldPerDay: number;
}

function goldPerDayOf({upgrade, unlocks, newVisitors}: UpgradeView, view: ShopView, log: SalesLog): number {
    const customers = view.customersToday, effect = upgrade.effect, itemCount = view.items().length;
    let gold = effect.customersPerDay * log.profitPerCustomer;
    gold += effect.highestPriceFraction * log.takingsPerCustomer * customers;
    gold += effect.patience * EXTRA_TRY_PRICE_FRACTION * log.shortTemperedShare * log.takingsPerCustomer * customers;
    gold += effect.shelfSpace * LOT_UNITS_PER_SHELF_SPACE * LOT_SHARE * customers * log.profitPerCustomer;
    gold += newVisitors * NEW_VISITOR_SHARE * NEW_VISITOR_EXTRA_PRICE_FRACTION * log.takingsPerCustomer * customers;
    for (const {listPrice, restockCost} of unlocks) {
        const profit = listPrice * log.markup - restockCost;
        gold += Math.max(NOTHING, profit - log.profitPerCustomer) * customers / (itemCount + NEW_ITEM);
    }
    return gold;
}

function stockGoldOf(view: ShopView): number {
    return view.items().reduce((total, {usualRestockCost, stock}) => total + (stock === NOTHING ? usualRestockCost : NOTHING), NOTHING);
}

export function goldEarnedPerDay(view: ShopView, log: SalesLog): number {
    return log.profitPerCustomer * view.customersToday - view.rentTomorrow;
}

function daysToDeed(view: ShopView, log: SalesLog): number {
    const goldPerDay = goldEarnedPerDay(view, log);
    return goldPerDay <= NOTHING ? Number.POSITIVE_INFINITY : (view.deedGold - view.gold) / goldPerDay;
}

export function bestInvestment(view: ShopView, log: SalesLog, offered: readonly UpgradeView[]): number | undefined {
    const days = daysToDeed(view, log);
    const worthwhile = offered
        .map((offer): Prospect => ({index: offer.index, cost: offer.upgrade.cost, goldPerDay: goldPerDayOf(offer, view, log)}))
        .filter(prospect => prospect.goldPerDay * days >= prospect.cost * WORTHWHILE_RETURN)
        .sort((left, right) => right.goldPerDay / right.cost - left.goldPerDay / left.cost);
    const spendable = view.gold - view.rentTomorrow - stockGoldOf(view), earnedByTomorrow = log.profitPerCustomer * view.customersToday - view.rentTonight;
    for (const {index, cost} of worthwhile) {
        if (cost <= spendable) return index;
        if (cost <= spendable + earnedByTomorrow) return undefined;
    }
    return undefined;
}

export function cheapestAffordable(view: ShopView, offered: readonly UpgradeView[]): number | undefined {
    return offered
        .filter(({upgrade}) => upgrade.cost <= view.gold - view.rentTomorrow)
        .sort((left, right) => left.upgrade.cost - right.upgrade.cost)[0]?.index;
}
