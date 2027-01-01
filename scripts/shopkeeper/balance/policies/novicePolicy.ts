import type {RandomSource} from "../../../../src/engine/math";
import type {CustomerView, ShopView, UpgradeView} from "../shopView";
import {VisitForm} from "../../../../demo/shopkeeper/generated/resources";
import {favouriteLot} from "./fairLots";
import type {LotPlan} from "./fairLots";
import {ACCEPT, askFor, REFUSE, suggest} from "./shopPolicy";
import type {Answer, ShopPolicy} from "./shopPolicy";

const EMPTY_SHELF = 0;
const MORNING_UNITS = 2;
const NO_GOLD = 0;
const NO_UPGRADES = 0;
const MOST_UPGRADES = 3;
const EVENINGS_SPENT_FRACTION = 0.5;
const SPARE_GOLD = 10;
const LOWEST_LIST_PRICE_FRACTION = 0.9;
const LIST_PRICE_SPREAD = 0.2;
const ASK_STEP_GOLD = 1;

export const NoviceHaggle = {
    TakesFirstOffer: "takesFirstOffer",
    AsksOnce: "asksOnce",
} as const;

export type NoviceHaggle = typeof NoviceHaggle[keyof typeof NoviceHaggle];

export class NovicePolicy implements ShopPolicy {
    private asked = false;
    private upgradesBought = NO_UPGRADES;

    public constructor(private readonly random: RandomSource, private readonly haggle: NoviceHaggle) {
    }

    public itemToRestock(view: ShopView): number | undefined {
        return !view.isMorning ? undefined : view.items().find(({stock, lotUnits, restockCost}) => stock - lotUnits < MORNING_UNITS && stock < view.shelfCapacity && view.gold - restockCost >= view.rentTonight)?.item;
    }

    public restocksForCustomer(view: ShopView, {missing}: CustomerView): boolean {
        const deliveryGold = missing.reduce((gold, {item, count}) => gold + view.item(item).restockCost * count, NO_GOLD);
        return this.haggle === NoviceHaggle.AsksOnce && missing.every(({item}) => view.isUnlocked(item)) && view.gold - deliveryGold >= view.rentTonight;
    }

    public meetCustomer(): void {
        this.asked = false;
    }

    public answer(view: ShopView, customer: CustomerView): Answer {
        if (customer.form === VisitForm.Advice && customer.goods.length === EMPTY_SHELF) return this.adviseFrom(view);
        if (customer.form === VisitForm.Seller) return customer.hasRoom && customer.offer <= customer.usualCostGold && view.gold - customer.offer >= view.rentTonight ? ACCEPT : REFUSE;
        if (customer.special !== undefined) return customer.special.canTake ? ACCEPT : REFUSE;
        if (customer.missing.length !== EMPTY_SHELF) return REFUSE;
        if (this.asked || this.haggle === NoviceHaggle.TakesFirstOffer || customer.form === VisitForm.Collect) return ACCEPT;
        this.asked = true;
        const nearListPrice = customer.listGold * (LOWEST_LIST_PRICE_FRACTION + LIST_PRICE_SPREAD * this.random.next());
        return askFor(Math.max(customer.offer + ASK_STEP_GOLD, Math.round(nearListPrice)));
    }

    private adviseFrom(view: ShopView): Answer {
        const onShelf = view.everyItem().filter(({stock}) => stock > EMPTY_SHELF);
        return onShelf.length === EMPTY_SHELF ? REFUSE : suggest(onShelf[Math.floor(this.random.next() * onShelf.length)].item);
    }

    public seeSale(): void {
    }

    public lotToSend(view: ShopView, onlyItemOrNullForAny: number | null): LotPlan | undefined {
        return favouriteLot(view, onlyItemOrNullForAny, ({item, count}) => view.item(item).listPrice * count);
    }

    public upgradeForFair(): undefined {
        return undefined;
    }

    public upgradeToBuy(view: ShopView, offered: readonly UpgradeView[]): number | undefined {
        if (this.upgradesBought >= MOST_UPGRADES || this.random.next() >= EVENINGS_SPENT_FRACTION) return undefined;
        const affordable = offered.filter(({upgrade}) => view.gold - upgrade.cost >= view.rentTomorrow + SPARE_GOLD);
        if (affordable.length === NO_UPGRADES) return undefined;
        this.upgradesBought++;
        return affordable[Math.floor(this.random.next() * affordable.length)].index;
    }
}
