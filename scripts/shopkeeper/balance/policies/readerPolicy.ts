import type {RandomSource} from "../../../../src/engine/math";
import {SpecialKind, VisitForm} from "../../../../demo/shopkeeper/generated/resources";
import type {ShopConfig, ShopPeople} from "../../../../demo/shopkeeper/generated/resources";
import type {CustomerView, ShopView, UpgradeView} from "../shopView";
import {mostProfitableLot, upgradePaidByLot} from "./fairLots";
import type {LotPlan} from "./fairLots";
import {bestStocked, plannedUnits} from "./stocking";
import {ACCEPT, askFor, LOOK, REFUSE} from "./shopPolicy";
import type {Answer} from "./shopPolicy";
import {Investing, SkilledPolicy} from "./skilledPolicy";

const NO_REGULAR = -1;
const NONE = 0;
const ONE = 1;
const TWICE = 2;
const MISREAD_CHANCE = 0.125;
const FOOLED_CHANCE = 0.35;
const HUNCH_NOISE = 0.08;
const HALF = 0.5;
const PROMISED_GOLD_FRACTION = 0.8;
const PROMISED_DAYS = 3;
const PLAN_STEPS = 8;
const MOST_PLANNED_TRIES = 3;
const NO_MANNER = -1;
const LOST_VISIT_VALUE = 0;
const TRUST_WORTH_FRACTION = 0.2;
const UNLOCKED_WORTH = 0.95;
const LOCKED_WORTH = 0.6;
const FIRST_BID_FRACTION = 0.62;
const LATER_BID_FRACTION = 0.85;
const ARCANE_SUPPLIER = "Arcane supplier";

const PLACEHOLDER = /\{\w+\}/;

function sameOpening(template: string, words: string): boolean {
    const longest = template.split(PLACEHOLDER).reduce((found, part) => part.length > found.length ? part : found, "");
    return words.includes(longest);
}

interface GoldRange {
    readonly lowest: number;
    readonly highest: number;
}

interface Outlook extends GoldRange {
    readonly offer: number;
    readonly tries: number;
}

interface Plan {
    readonly ask: number;
    readonly worth: number;
}

export class ReaderPolicy extends SkilledPolicy {
    private readonly hunches = new Map<string, number>();
    private range: GoldRange = {lowest: NONE, highest: NONE};
    private lastAsk = NONE;
    private readsManner = NONE;

    public constructor(private readonly people: ShopPeople, private readonly config: ShopConfig, private readonly random: RandomSource) {
        super(Investing.BuysUpgrades);
    }

    public override itemToRestock(view: ShopView): number | undefined {
        return bestStocked(view, view.isMorning ? plannedUnits : () => view.unitsInspected);
    }

    public override meetCustomer(view: ShopView, customer: CustomerView): void {
        super.meetCustomer(view, customer);
        this.lastAsk = NONE;
        this.readsManner = this.mannerReadFrom(customer);
        this.range = this.expectedRange(view, customer);
    }

    public override answer(view: ShopView, customer: CustomerView): Answer {
        if (customer.form === VisitForm.Seller) return this.buy(view, customer);
        if (customer.form === VisitForm.Order) return this.canPromise(view, customer) ? this.haggle(view, customer) : REFUSE;
        return super.answer(view, customer);
    }

    public override lotToSend(view: ShopView, onlyItemOrNullForAny: number | null): LotPlan | undefined {
        return mostProfitableLot(view, onlyItemOrNullForAny);
    }

    public override upgradeForFair(view: ShopView, offered: readonly UpgradeView[]): number | undefined {
        return upgradePaidByLot(view, this.log, offered, ARCANE_SUPPLIER);
    }

    protected override meetSpecial(view: ShopView, {special}: CustomerView): Answer {
        const units = view.items().reduce((total, {stock}) => total + stock, NONE);
        if (special?.kind === SpecialKind.Rival) return units >= view.customersLeftToday ? REFUSE : ACCEPT;
        return special?.canTake === true ? ACCEPT : REFUSE;
    }

    private canPromise(view: ShopView, {goods, usualCostGold}: CustomerView): boolean {
        return usualCostGold <= view.gold * PROMISED_GOLD_FRACTION && goods.every(({item, count}) => count + view.unitsDueBy(item, PROMISED_DAYS) <= view.shelfCapacity);
    }

    protected override haggle(view: ShopView, customer: CustomerView): Answer {
        if (this.lastAsk === NONE) this.range = this.expectedRange(view, customer);
        else this.learnFrom(customer);
        const cap = this.priceCap(view, customer), ask = Math.min(cap, this.bestAsk(customer));
        this.lastAsk = ask;
        return ask > customer.offer ? askFor(ask) : ACCEPT;
    }

    private hunchFor(subject: string): number {
        const known = this.hunches.get(subject);
        if (known !== undefined) return known;
        const hunch = ONE + (this.random.next() * TWICE - ONE) * HUNCH_NOISE;
        this.hunches.set(subject, hunch);
        return hunch;
    }

    private mannerReadFrom({manner, words}: CustomerView): number {
        const {manners} = this.people, sharesWords = manners[manner].disguises.length !== NONE && !manners[manner].openings.some(opening => sameOpening(opening, words));
        if (sharesWords && this.random.next() < FOOLED_CHANCE) {
            const other = manners.findIndex((each, index) => index !== manner && each.disguises.some(disguise => sameOpening(disguise, words)));
            if (other >= NONE) return other;
        }
        return this.random.next() < MISREAD_CHANCE ? Math.floor(this.random.next() * manners.length) : manner;
    }

    private expectedRange(view: ShopView, customer: CustomerView): GoldRange {
        const worth = customer.goods.reduce((gold, {item, count}) => gold + this.config.items[item].price * this.config.items[item].leeway * view.factorsOf(item) * this.hunchFor(`item ${item}`) * count, NONE);
        if (customer.form === VisitForm.Order) return this.withOffer(customer, {lowest: customer.listGold * this.people.order.limitFraction.lowest, highest: customer.listGold * this.people.order.limitFraction.highest}, this.people.order.openingFraction);
        const rivalGold = customer.listGold * view.rivalFraction, rival = this.people.specials.rival;
        if (rivalGold > NONE && customer.regular === NO_REGULAR && customer.form !== VisitForm.Advice) return this.withOffer(customer, {lowest: rivalGold * rival.limitFraction.lowest, highest: rivalGold * rival.limitFraction.highest}, rival.openingFraction);
        const purse = this.config.customerKinds[customer.kind].limitFraction, manner = this.people.manners[this.readsManner], trust = customer.regular === NO_REGULAR ? ONE : this.people.trust.priceFactors[view.trustOf(customer.regular)];
        const factor = worth * trust * this.hunchFor(`kind ${customer.kind}`) * this.hunchFor(`manner ${this.readsManner}`) * (customer.form === VisitForm.Advice ? this.people.advice.goodFactor : ONE);
        return this.withOffer(customer, {lowest: factor * purse.lowest * manner.limitFraction.lowest, highest: factor * purse.highest * manner.limitFraction.highest}, manner.openingFraction);
    }

    private withOffer({offer}: CustomerView, {lowest, highest}: GoldRange, opening: GoldRange): GoldRange {
        const low = Math.max(offer, lowest, offer / opening.highest), high = Math.min(highest, offer / opening.lowest);
        return high >= low ? {lowest: low, highest: high} : {lowest: Math.max(offer, Math.min(lowest, low)), highest: Math.max(offer, Math.min(highest, low))};
    }

    private learnFrom({offer, heardClose, heardWince}: CustomerView): void {
        if (heardWince && this.random.next() >= MISREAD_CHANCE) {
            this.range = {lowest: this.lastAsk, highest: Math.max(this.lastAsk, this.range.highest)};
            return;
        }
        const closeFactor = ONE + this.config.haggle.closeFraction, highest = Math.max(offer, heardClose === true ? this.lastAsk - ONE : this.lastAsk / closeFactor);
        const lowest = Math.max(offer, heardClose === true ? this.lastAsk / closeFactor : Math.min(this.range.lowest, highest));
        this.range = {lowest: Math.min(lowest, highest), highest};
    }

    private bestAsk({offer, patience, temper, manner, form}: CustomerView): number {
        const steepHearts = form === VisitForm.Order ? ONE : this.people.manners[temper === NO_MANNER ? manner : temper].steepHearts;
        return Math.max(offer, Math.floor(this.plan({...this.range, offer, tries: Math.min(patience, MOST_PLANNED_TRIES)}, steepHearts).ask));
    }

    private plan(outlook: Outlook, steepHearts: number): Plan {
        const {lowest, highest, offer, tries} = outlook, spread = highest - lowest, closeFactor = ONE + this.config.haggle.closeFraction;
        let best: Plan = {ask: offer, worth: offer};
        if (tries <= NONE) return {ask: offer, worth: LOST_VISIT_VALUE};
        for (let step = NONE; step <= PLAN_STEPS && spread >= ONE; step++) {
            const ask = lowest + spread * step / PLAN_STEPS, refused = (ask - lowest) / spread, tooFar = Math.min(refused, Math.max(NONE, ask / closeFactor - lowest) / spread), nearly = refused - tooFar;
            const raised = {lowest, highest: ask, offer: offer + (Math.max(offer, (lowest + ask) * HALF) - offer) * HALF};
            const worth = ask * (ONE - refused) + (nearly === NONE ? NONE : nearly * this.plan({...raised, tries: tries - ONE}, steepHearts).worth) + (tooFar === NONE ? NONE : tooFar * this.plan({...raised, tries: tries - steepHearts}, steepHearts).worth);
            if (worth > best.worth) best = {ask, worth};
        }
        return best;
    }

    private priceCap(view: ShopView, {regular, listGold}: CustomerView): number {
        if (regular === NO_REGULAR) return this.config.haggle.highestAsk;
        const {fairFraction, dearFraction} = this.people.regulars[regular], fairGold = Math.ceil(listGold * fairFraction), dearGold = Math.ceil(listGold * dearFraction);
        const gainsTrust = view.trustOf(regular) < this.people.trust.most && this.range.highest <= fairGold * (ONE + TRUST_WORTH_FRACTION);
        return gainsTrust ? fairGold : dearGold;
    }

    private buy(view: ShopView, customer: CustomerView): Answer {
        const {seller} = this.people, {offer, patience, words, looked, goods, hasRoom, usualCostGold, listGold} = customer, [{item}] = goods;
        const worth = view.isUnlocked(item) ? usualCostGold * UNLOCKED_WORTH : listGold * LOCKED_WORTH;
        if (!hasRoom) return REFUSE;
        if (!looked && patience > ONE && seller.shiftyOpenings.some(opening => sameOpening(opening, words))) return LOOK;
        const affordable = view.gold - view.rentTonight, bid = Math.floor(Math.min(affordable, offer * (this.lastAsk === NONE ? FIRST_BID_FRACTION : LATER_BID_FRACTION)));
        this.lastAsk = bid;
        if (offer <= worth && (patience <= ONE || bid >= offer) && offer <= affordable) return ACCEPT;
        if (patience <= ONE || bid < ONE) return REFUSE;
        return askFor(Math.max(ONE, Math.min(bid, Math.floor(worth))));
    }
}
