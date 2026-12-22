import type {RandomSource} from "../../../../src/engine/math";
import type {CustomerView, ShopView, UpgradeView} from "../shopView";
import {ACCEPT, askFor} from "./shopPolicy";
import type {Answer, ShopPolicy} from "./shopPolicy";

const EMPTY_SHELF = 0;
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
        return view.items().find(({stock, restockCost}) => stock === EMPTY_SHELF && view.gold - restockCost >= view.rentTonight)?.item;
    }

    public restocksForCustomer(): boolean {
        return false;
    }

    public meetCustomer(): void {
        this.asked = false;
    }

    public answer(view: ShopView, customer: CustomerView): Answer {
        if (this.asked || this.haggle === NoviceHaggle.TakesFirstOffer) return ACCEPT;
        this.asked = true;
        const nearListPrice = view.item(customer.item).listPrice * (LOWEST_LIST_PRICE_FRACTION + LIST_PRICE_SPREAD * this.random.next());
        return askFor(Math.max(customer.offer + ASK_STEP_GOLD, Math.round(nearListPrice)));
    }

    public seeSale(): void {
    }

    public upgradeToBuy(view: ShopView, offered: readonly UpgradeView[]): number | undefined {
        if (this.upgradesBought >= MOST_UPGRADES || this.random.next() >= EVENINGS_SPENT_FRACTION) return undefined;
        const affordable = offered.filter(({upgrade}) => view.gold - upgrade.cost >= view.rentTomorrow + SPARE_GOLD);
        if (affordable.length === NO_UPGRADES) return undefined;
        this.upgradesBought++;
        return affordable[Math.floor(this.random.next() * affordable.length)].index;
    }
}
