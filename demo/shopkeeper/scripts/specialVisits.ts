import {goodsCountOf, listPriceOf, stockOf} from "./goods";
import {mannerNamed, SHIFTY_MANNER} from "./manners";
import {marketCostOf, usualCostOf} from "./market";
import {amountIn, countIn, happens, pickedOf} from "./picking";
import {shelfCapacityOf, unlockedItemsOf} from "./shopUpgrades";
import {giveTries, LEAST_GOLD, openingOfferOf, pickedLotOf, rollWince} from "./visitParts";
import type {Shop} from "./visitParts";
import {freshTemplate, wordsFor} from "./visitWords";
import {SpecialKind, VisitForm} from "../generated/resources";
import type {Visit} from "../generated/resources";

const NONE = 0;
const ONE_ANSWER = 1;
const ALWAYS = 1;

function orderFeast(shop: Shop, visit: Visit): void {
    const {config, people: {specials: {feast}}, state, random} = shop;
    visit.form = VisitForm.Order;
    visit.goods = pickedLotOf(shop, unlockedItemsOf(config, state), {units: countIn(feast.units, random), secondItemChance: ALWAYS, mostListGold: feast.mostListGold});
    visit.dueDay = state.day + feast.days;
    visit.limit = Math.max(LEAST_GOLD, Math.round(listPriceOf(config, visit.goods) * amountIn(feast.limitFraction, random)));
    visit.offer = openingOfferOf(shop, visit, amountIn(feast.openingFraction, random));
    giveTries(shop, visit, countIn(feast.patience, random));
    rollWince(shop, visit);
    visit.words = wordsFor(config, visit, feast.words);
}

function crateItemOf({config, people: {specials: {merchant}}, state, random}: Shop, units: number): number {
    const unlocked = unlockedItemsOf(config, state), roomy = unlocked.filter(item => stockOf(state, item) + units <= shelfCapacityOf(config, state));
    const dearestFirst = (roomy.length === NONE ? unlocked : roomy).sort((left, right) => usualCostOf(config, right) - usualCostOf(config, left));
    return pickedOf(dearestFirst.slice(NONE, merchant.dearestGoods), random);
}

function sellCrate(shop: Shop, visit: Visit): void {
    const {config, people: {specials: {merchant}}, people, state, random} = shop, units = Math.min(countIn(merchant.units, random), shelfCapacityOf(config, state));
    const item = crateItemOf(shop, units), cheapestGold = units * Math.min(usualCostOf(config, item), marketCostOf(config, state, item));
    visit.form = VisitForm.Seller;
    visit.goods = [goodsCountOf(item, units)];
    visit.offer = Math.max(LEAST_GOLD, Math.round(cheapestGold * amountIn(merchant.askFraction, random)));
    visit.limit = Math.min(visit.offer, Math.max(LEAST_GOLD, Math.round(cheapestGold * amountIn(merchant.lowestFraction, random))));
    visit.flawed = happens(merchant.flawChance, random);
    giveTries(shop, visit, countIn(merchant.patience, random));
    if (visit.flawed) visit.manner = mannerNamed(people, SHIFTY_MANNER);
    visit.words = wordsFor(config, visit, visit.flawed ? merchant.shiftyWords : merchant.words);
}

function askForGift({config, people: {specials: {temple}}, state, random}: Shop, visit: Visit): void {
    const cheap = unlockedItemsOf(config, state).filter(item => config.items[item].cost <= temple.mostCostGold);
    visit.goods = [goodsCountOf(pickedOf(cheap, random), temple.units)];
    visit.words = wordsFor(config, visit, temple.words);
}

export function rollSpecialVisit(shop: Shop, visit: Visit, special: number): Visit {
    const {people: {specials}} = shop;
    Object.assign(visit, {special, form: VisitForm.Special, patience: ONE_ANSWER, startingPatience: ONE_ANSWER});
    switch (specials.days[special].kind) {
        case SpecialKind.Rival:
            visit.words = specials.rival.words;
            break;
        case SpecialKind.Feast:
            orderFeast(shop, visit);
            break;
        case SpecialKind.Merchant:
            sellCrate(shop, visit);
            break;
        case SpecialKind.Temple:
            askForGift(shop, visit);
            break;
        case SpecialKind.Inspector:
            break;
    }
    return visit;
}

export function compareWithRival(shop: Shop, visit: Visit): void {
    const {config, people: {specials: {rival}}, people, state, random} = shop;
    const rivalGold = Math.max(LEAST_GOLD, Math.round(listPriceOf(config, visit.goods) * state.special.rivalFraction));
    visit.limit = Math.max(LEAST_GOLD, Math.round(rivalGold * amountIn(rival.limitFraction, random)));
    visit.offer = Math.max(LEAST_GOLD, Math.round(visit.limit * amountIn(rival.openingFraction, random)));
    visit.words = wordsFor(config, visit, freshTemplate(people, state, rival.openings, random), {rival: rivalGold});
    rollWince(shop, visit);
}
