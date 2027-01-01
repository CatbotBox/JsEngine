import type {World} from "@jsengine/engine/core";
import {Random} from "@jsengine/engine/math";
import {CustomerMood} from "./components";
import type {Customer} from "./components";
import {continueDeal, DealOutcome, finishDeal, react} from "./dealEnds";
import {countOf, goodsCountOf, goodsPhrase, goodsTally, hasGoods, listPriceOf, stockChangedBy, stockOf, supplierCostOf, unitsIn} from "./goods";
import {priceMannerOf, temperMannerOf} from "./manners";
import {amountIn} from "./picking";
import {DealFeeling, dealFeeling, lowerTrust, meetRegular, NO_REGULAR, raiseTrust, takeGift, TrustChange, trustStars} from "./regulars";
import {hearFromRegular, newsPhraseOf} from "./rumours";
import {isGreatSale, showGreatSalePopup, showSalePopup} from "./salePopup";
import {earnOrderGoals, earnSaleGoals, earnTrustGoals} from "./shopGoals";
import {itemName, record, signedGold} from "./shopRules";
import {playShopSound} from "./shopSounds";
import {agreeWithSpecial, refuseSpecial} from "./specialDeals";
import {specialKindOf} from "./specialDays";
import {awaitsAdvice, canHaggle, canLook, sellsGoods} from "./visitForms";
import {adviceFactorOf, answerAdvice, hasRoomFor} from "./visitRolling";
import {freshTemplate, wordsFor} from "./visitWords";
import {ShopConfig, ShopOrder, ShopPeople, ShopState, SpecialKind, VisitForm, Wince} from "../generated/resources";
import type {DayNotes, Manner, RunTotals, Visit} from "../generated/resources";

const NONE = 0;
const ONE = 1;
const LEAST_GOLD = 1;
const WHOLE = 1;
const BOUGHT = 1;
const SOLD = -1;

interface Deal {
    readonly config: ShopConfig;
    readonly people: ShopPeople;
    readonly state: ShopState;
    readonly random: Random;
    readonly visit: Visit;
}

function dealIn(world: World): Deal {
    const state = world.resources.get(ShopState), visit = state.customer?.visit;
    if (visit === undefined) throw new Error("There is no customer in the shop to deal with");
    return {config: world.resources.get(ShopConfig), people: world.resources.get(ShopPeople), state, random: world.resources.getOrCreate(Random), visit};
}

export function repairGoldOf(config: ShopConfig, people: ShopPeople, visit: Readonly<Visit>): number {
    return visit.flawed ? Math.max(LEAST_GOLD, Math.round(supplierCostOf(config, visit.goods) * people.seller.repairFraction)) : NONE;
}

export function orderFineOf(people: ShopPeople, state: ShopState, priceGold: number): number {
    return Math.min(state.gold, Math.round(priceGold * people.order.fineFraction));
}

export function obstacleOf(config: ShopConfig, state: ShopState, visit: Readonly<Visit>, priceGold: number): string | undefined {
    if (visit.form === VisitForm.Seller) {
        if (!hasRoomFor(config, state, visit.goods)) return "That shelf is full.";
        return state.gold < priceGold ? "Not enough gold." : undefined;
    }
    return sellsGoods(visit) && !hasGoods(state, visit.goods) ? "Not on the shelf." : undefined;
}

function ordersWithout({orders}: ShopState, {dueDay, special}: Readonly<Visit>): ShopOrder[] {
    return orders.filter(order => order.dueDay !== dueDay || order.special !== special);
}

function noteBestSale(best: DayNotes | RunTotals, name: string, priceGold: number): void {
    if (priceGold <= best.bestGold) return;
    best.bestItem = name;
    best.bestGold = priceGold;
}

function regularNameOf({people, visit}: Deal): string {
    return people.regulars[visit.regular].name;
}

function trustLineOf(deal: Deal, change: TrustChange): string {
    const {people, state, visit} = deal, {trust, awayUntilDay} = state.regulars[visit.regular], stars = `Trust ${trustStars(people, trust)}`;
    if (change === TrustChange.Down) return awayUntilDay > state.day ? `${regularNameOf(deal)} is upset and stays away until day ${awayUntilDay}. ${stars}` : `${regularNameOf(deal)} is upset. ${stars}`;
    return `${regularNameOf(deal)} likes that. ${stars}`;
}

function hearNews({config, people, state, visit}: Deal): string | undefined {
    if (state.rumourRegular !== NO_REGULAR || state.regulars[visit.regular].trust < people.trust.newsFrom) return undefined;
    hearFromRegular(state, visit.regular);
    return `${people.regulars[visit.regular].newsWords}. Tomorrow: ${newsPhraseOf(config, state.rumour)}.`;
}

function receiveGift({config, people, state, visit}: Deal): string | undefined {
    const {trust} = state.regulars[visit.regular], gift = trust >= people.trust.most ? takeGift(config, people, state, visit.regular) : undefined;
    return gift === undefined ? undefined : `${people.regulars[visit.regular].name} gives you ${goodsPhrase(config, [gift])}: "${people.regulars[visit.regular].giftWords}"`;
}

function rememberDeal(world: World, deal: Deal, feeling: DealFeeling): string {
    const {people, state, visit} = deal;
    if (visit.regular === NO_REGULAR) return "";
    meetRegular(state, visit.regular);
    const change = feeling === DealFeeling.Fair ? raiseTrust(people, state, visit.regular) : feeling === DealFeeling.Dear ? lowerTrust(people, state, visit.regular) : TrustChange.None;
    if (change === TrustChange.Full) earnTrustGoals(world);
    const {gift, trustLost, trustGained} = deal.config.sounds, given = feeling === DealFeeling.Dear ? undefined : receiveGift(deal);
    if (given !== undefined) playShopSound(world, gift);
    else if (change !== TrustChange.None) playShopSound(world, change === TrustChange.Down ? trustLost : trustGained);
    const told = feeling === DealFeeling.Dear ? undefined : given ?? hearNews(deal);
    return told ?? (change === TrustChange.None ? "" : trustLineOf(deal, change));
}

function disappoint(deal: Deal): string {
    const {people, state, visit} = deal;
    if (visit.regular === NO_REGULAR) return "";
    meetRegular(state, visit.regular);
    return trustLineOf(deal, lowerTrust(people, state, visit.regular));
}

function sellGoods(world: World, customer: Customer, deal: Deal, priceGold: number): void {
    const {config, people, state, visit} = deal, {goods} = visit, margin = priceGold - supplierCostOf(config, goods), units = unitsIn(goods);
    state.stock = stockChangedBy(state.stock, goods, SOLD);
    state.gold += priceGold;
    state.salesToday += units;
    state.earnedToday += priceGold;
    state.run.itemsSold += units;
    state.today.deals++;
    const name = goodsTally(config, goods), short = units === ONE ? name : `${units} goods`;
    noteBestSale(state.today, short, priceGold);
    noteBestSale(state.run, short, priceGold);
    const delivered = visit.form === VisitForm.Collect;
    if (delivered) state.orders = ordersWithout(state, visit);
    const feeling = visit.regular === NO_REGULAR ? DealFeeling.Fine : delivered ? DealFeeling.Fair : dealFeeling(config, people.regulars[visit.regular], goods, priceGold);
    const sold = `(${signedGold(margin)})`, told = rememberDeal(world, deal, feeling);
    record(world, `Sold ${name}: ${priceGold}g ${sold}.${told === "" ? "" : ` ${told}`}`, `Sold ${short}: ${priceGold}g ${sold}.`);
    react(customer, CustomerMood.Happy);
    const great = isGreatSale(config, goods, priceGold);
    playShopSound(world, delivered ? config.sounds.orderHandedOver : great ? config.sounds.greatSale : config.sounds.sale);
    if (great) showGreatSalePopup(world, priceGold);
    else showSalePopup(world, priceGold);
    earnSaleGoals(world, visit, priceGold);
    if (delivered) earnOrderGoals(world);
    finishDeal(world);
}

function buyFromSeller(world: World, customer: Customer, {config, people, state, visit}: Deal, priceGold: number): void {
    const repairGold = Math.min(state.gold - priceGold, repairGoldOf(config, people, visit)), name = goodsTally(config, visit.goods), spentGold = priceGold + repairGold;
    state.stock = stockChangedBy(state.stock, visit.goods, BOUGHT);
    state.gold -= spentGold;
    state.spentToday += spentGold;
    state.today.deals++;
    const saved = supplierCostOf(config, visit.goods) - spentGold, worth = saved >= NONE ? `${saved}g under` : `${-saved}g over`;
    const line = repairGold > NONE ? `Bought ${name} for ${priceGold}g. Mending the crack cost ${repairGold}g: ${worth} the usual cost.` : `Bought ${name} for ${priceGold}g, ${worth} the usual cost.`;
    record(world, line, `Bought ${name} for ${spentGold}g.`);
    react(customer, CustomerMood.Happy);
    playShopSound(world, specialKindOf(people, visit.special) === SpecialKind.Merchant ? config.sounds.crateBought : config.sounds.restock);
    finishDeal(world);
}

function agreeOnOrder(world: World, customer: Customer, {config, state, visit}: Deal, priceGold: number): void {
    state.orders = [...state.orders, Object.assign(new ShopOrder(), {kind: visit.kind, regular: visit.regular, special: visit.special, goods: visit.goods.map(({item, count}) => goodsCountOf(item, count)), priceGold, dueDay: visit.dueDay})];
    state.today.deals++;
    meetRegular(state, visit.regular);
    record(world, `Order for day ${visit.dueDay}: ${goodsTally(config, visit.goods)} for ${priceGold}g.`, `Order for day ${visit.dueDay}: ${priceGold}g.`);
    react(customer, CustomerMood.Happy);
    playShopSound(world, config.sounds.orderAgreed);
    finishDeal(world);
}

function agreeOn(world: World, customer: Customer, deal: Deal, priceGold: number): DealOutcome {
    if (obstacleOf(deal.config, deal.state, deal.visit, priceGold) !== undefined) return DealOutcome.Impossible;
    if (deal.visit.form === VisitForm.Seller) buyFromSeller(world, customer, deal, priceGold);
    else if (deal.visit.form === VisitForm.Order) agreeOnOrder(world, customer, deal, priceGold);
    else sellGoods(world, customer, deal, priceGold);
    return DealOutcome.Agreed;
}

function stormOut(world: World, customer: Customer, deal: Deal, line: string): DealOutcome {
    const told = disappoint(deal);
    record(world, told === "" ? line : `${line} ${told}`, "A customer stormed out.");
    deal.state.today.stormedOut++;
    react(customer, CustomerMood.Stormed);
    playShopSound(world, deal.config.sounds.stormOut);
    if (told !== "") playShopSound(world, deal.config.sounds.trustLost);
    finishDeal(world);
    return DealOutcome.WalkedOut;
}

function closeMarginOf(config: ShopConfig, {limit}: Readonly<Visit>): number {
    return Math.ceil(limit * config.haggle.closeFraction);
}

export function isCloseAsk(config: ShopConfig, visit: Readonly<Visit>, askGold: number): boolean {
    const beyond = visit.form === VisitForm.Seller ? visit.limit - askGold : askGold - visit.limit;
    return beyond <= closeMarginOf(config, visit);
}

export function isWithinLimit(visit: Readonly<Visit>, askGold: number): boolean {
    return visit.form === VisitForm.Seller ? askGold >= visit.limit : askGold <= visit.limit;
}

function winces({offer, patience, wince}: Readonly<Visit>, askGold: number): boolean {
    return wince === Wince.Coming && patience > ONE && askGold - offer > ONE;
}

function winceAt(world: World, customer: Customer, deal: Deal, askGold: number): DealOutcome {
    const {config, people, state, visit, random} = deal, {raiseFraction, winceReplies} = priceMannerOf(people, visit);
    visit.wince = Wince.Shown;
    visit.patience--;
    visit.offer = Math.min(askGold - ONE, Math.max(visit.offer + ONE, Math.round(visit.offer + (askGold - visit.offer) * amountIn(raiseFraction, random))));
    return continueDeal(world, customer, visit, wordsFor(config, visit, freshTemplate(people, state, winceReplies, random)), CustomerMood.Close, config.sounds.ouch);
}

function meetHalfway(visit: Visit, raiseFraction: number): void {
    if (visit.form === VisitForm.Seller) visit.offer = Math.max(visit.limit, Math.min(visit.offer - ONE, Math.round(visit.offer - (visit.offer - visit.limit) * raiseFraction)));
    else visit.offer = Math.min(visit.limit, Math.max(visit.offer + ONE, Math.round(visit.offer + (visit.limit - visit.offer) * raiseFraction)));
}

interface Temper {
    readonly raiseFraction: Manner["raiseFraction"];
    readonly steepHearts: number;
    readonly coolFraction: number;
    readonly closeReplies: readonly string[];
    readonly steepReplies: readonly string[];
}

function temperOf({people, visit}: Deal): Temper {
    if (visit.form === VisitForm.Seller) return {...people.seller, steepHearts: ONE, coolFraction: NONE};
    const {raiseFraction, closeReplies} = priceMannerOf(people, visit), {steepHearts, coolFraction, steepReplies} = temperMannerOf(people, visit);
    return {raiseFraction, closeReplies, steepHearts, coolFraction, steepReplies};
}

export function takeOffer(world: World, customer: Customer): DealOutcome {
    const deal = dealIn(world);
    if (deal.visit.form === VisitForm.Special) return agreeWithSpecial(world, customer, deal.visit);
    return awaitsAdvice(deal.visit) ? DealOutcome.Impossible : agreeOn(world, customer, deal, deal.visit.offer);
}

export function askCustomer(world: World, customer: Customer, askGold: number): DealOutcome {
    const deal = dealIn(world), {config, people, state, visit, random} = deal, selling = visit.form !== VisitForm.Seller;
    if (!canHaggle(visit) || obstacleOf(config, state, visit, askGold) !== undefined) return DealOutcome.Impossible;
    state.today.asks++;
    if (isWithinLimit(visit, askGold)) {
        if (winces(visit, askGold)) return winceAt(world, customer, deal, askGold);
        return agreeOn(world, customer, deal, selling ? Math.max(askGold, visit.offer) : Math.min(askGold, visit.offer));
    }
    visit.wince = Wince.No;
    const close = isCloseAsk(config, visit, askGold), {raiseFraction, steepHearts, coolFraction, closeReplies, steepReplies} = temperOf(deal);
    visit.patience = Math.max(NONE, visit.patience - (close ? ONE : steepHearts));
    if (visit.patience <= NONE) return stormOut(world, customer, deal, `${selling ? "Asked" : "Offered"} ${askGold}g for ${goodsTally(config, visit.goods)}; the customer stormed out.`);
    if (!close) visit.limit = Math.max(visit.offer, Math.round(visit.limit * (WHOLE - coolFraction)));
    meetHalfway(visit, amountIn(raiseFraction, random));
    return continueDeal(world, customer, visit, wordsFor(config, visit, freshTemplate(people, state, close ? closeReplies : steepReplies, random)), close ? CustomerMood.Close : CustomerMood.Steep);
}

export function suggestItem(world: World, customer: Customer, item: number): DealOutcome {
    const deal = dealIn(world), {config, people, state, visit, random} = deal;
    if (!awaitsAdvice(visit) || stockOf(state, item) <= NONE) return DealOutcome.Impossible;
    const suits = adviceFactorOf(config, people, people.advice.needs[visit.need], item) > NONE;
    if (suits) {
        answerAdvice(config, people, state, random, visit, item);
        state.counterGoods = visit.goods;
        return continueDeal(world, customer, visit, "", CustomerMood.Close, config.sounds.goodAdvice);
    }
    visit.patience--;
    if (visit.patience <= NONE) return stormOut(world, customer, deal, `${itemName(world, item)} was no help either; the customer left.`);
    const suggested = {...visit, goods: [goodsCountOf(item)]};
    return continueDeal(world, customer, visit, wordsFor(config, suggested, freshTemplate(people, state, people.advice.wrongReplies, random)), CustomerMood.Steep);
}

export function lookAtGoods(world: World, customer: Customer): DealOutcome {
    const deal = dealIn(world), {config, people: {seller}, people, state, visit, random} = deal;
    if (!canLook(visit)) return DealOutcome.Impossible;
    visit.looked = true;
    if (visit.flawed) {
        state.message = `A crack! Mending it costs ${repairGoldOf(config, people, visit)}g, so the price comes down.`;
        visit.offer = Math.max(LEAST_GOLD, Math.round(visit.offer * (WHOLE - seller.caughtFraction)));
        visit.limit = Math.min(visit.offer, Math.max(LEAST_GOLD, Math.round(visit.limit * (WHOLE - seller.caughtFraction))));
    } else visit.patience--;
    if (visit.patience <= NONE) return stormOut(world, customer, deal, "Nothing was wrong with it, and the seller had enough.");
    return continueDeal(world, customer, visit, wordsFor(config, visit, freshTemplate(people, state, visit.flawed ? seller.caughtReplies : seller.soundReplies, random)), visit.flawed ? CustomerMood.Close : CustomerMood.Steep, visit.flawed ? config.sounds.crackFound : config.sounds.haggle);
}

function missOrder(deal: Deal): string {
    const {people, state, visit} = deal, fineGold = orderFineOf(people, state, visit.offer);
    state.gold -= fineGold;
    state.spentToday += fineGold;
    state.orders = ordersWithout(state, visit);
    return `The order was not ready: you paid back ${fineGold}g.`;
}

function turnDownLine({config, state, visit}: Deal): string {
    const name = goodsTally(config, visit.goods);
    switch (visit.form) {
        case VisitForm.Seller:
            return `Did not buy ${name}.`;
        case VisitForm.Order:
            return `Turned down an order of ${name}.`;
        default:
            if (awaitsAdvice(visit)) return "Had no advice to give.";
            return hasGoods(state, visit.goods) ? `Turned down ${visit.offer}g for ${name}.` : `Missed a sale: ${name}.`;
    }
}

export function refuseCustomer(world: World, customer: Customer): DealOutcome {
    const deal = dealIn(world), {config, state, visit} = deal;
    if (visit.form === VisitForm.Special) return refuseSpecial(world, customer, visit);
    const buys = sellsGoods(visit), ready = hasGoods(state, visit.goods);
    let sound = config.sounds.walkOut;
    if (visit.form === VisitForm.Collect) {
        const line = missOrder(deal), told = disappoint(deal);
        record(world, told === "" ? line : `${line} ${told}`, "An order was not ready.");
        sound = config.sounds.orderMissed;
    } else {
        const line = turnDownLine(deal), sentAway = buys && ready, told = sentAway ? disappoint(deal) : "";
        meetRegular(state, visit.regular);
        if (sentAway) state.today.sentAway++;
        else if (buys) state.today.missed = state.stock.map((held, item) => (state.today.missed[item] ?? NONE) + Math.max(NONE, countOf(visit.goods, item) - held));
        record(world, told === "" ? line : `${line} ${told}`, line);
        if (told !== "") sound = config.sounds.trustLost;
    }
    react(customer, CustomerMood.Sad);
    playShopSound(world, sound);
    finishDeal(world);
    return DealOutcome.WalkedOut;
}

export function openingAskOf(config: ShopConfig, state: ShopState, people: ShopPeople, visit: Readonly<Visit>): number {
    if (visit.form === VisitForm.Seller) return Math.min(visit.offer - config.haggle.askStepGold, Math.round(visit.offer * people.seller.openingBidFraction));
    return Math.max(listPriceOf(config, visit.goods), visit.offer + config.haggle.askStepGold);
}
