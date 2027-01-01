import type {World} from "@jsengine/engine/core";
import {formatHudText} from "@jsengine/engine/ui";
import {CustomerMood} from "./components";
import type {Customer} from "./components";
import {DealOutcome, finishDeal, react} from "./dealEnds";
import {goodsTally, hasGoods, stockChangedBy} from "./goods";
import {raiseEveryTrust} from "./regulars";
import {earnInspectionGoals, earnTrustGoals} from "./shopGoals";
import {record} from "./shopRules";
import {playShopSound} from "./shopSounds";
import {goodsMissedByInspector, isInspectorBack, specialKindOf} from "./specialDays";
import {ShopConfig, ShopPeople, ShopState, SpecialKind} from "../generated/resources";
import type {GoodsCount, Visit} from "../generated/resources";

const NONE = 0;
const GIVEN = -1;
const MOST_NAMED = 2;

export interface SpecialAnswers {
    readonly words: string;
    readonly take: string;
    readonly note: string;
    readonly canTake: boolean;
    readonly canRefuse: boolean;
}

function inspectorGoldOf({specials}: ShopPeople, state: ShopState, misses: boolean): number {
    const {prizeGold, fineGold, laterFineGold} = specials.inspector;
    return misses ? Math.min(state.gold, isInspectorBack(state) ? laterFineGold : fineGold) : prizeGold;
}

function missingNoteOf(config: ShopConfig, missed: readonly GoodsCount[]): string {
    const named = goodsTally(config, missed.slice(NONE, MOST_NAMED)), others = missed.length - MOST_NAMED;
    return others > NONE ? `Missing: ${named} and ${others} more` : `Missing: ${named}`;
}

function inspectorAnswersOf(config: ShopConfig, people: ShopPeople, state: ShopState): SpecialAnswers {
    const {pleased, missing, stillMissing, backInDays} = people.specials.inspector, missed = goodsMissedByInspector(config, people, state), misses = missed.length !== NONE;
    const values = {offer: inspectorGoldOf(people, state, misses), day: state.day + backInDays};
    const words = !misses ? pleased : isInspectorBack(state) ? stillMissing : missing;
    return {words: formatHudText(words, values), take: misses ? `Pay ${values.offer}g` : "Thank you", note: misses ? missingNoteOf(config, missed) : "", canTake: true, canRefuse: misses && !isInspectorBack(state)};
}

export function specialAnswersOf(config: ShopConfig, people: ShopPeople, state: ShopState, visit: Readonly<Visit>): SpecialAnswers {
    switch (specialKindOf(people, visit.special)) {
        case SpecialKind.Inspector:
            return inspectorAnswersOf(config, people, state);
        case SpecialKind.Temple: {
            const ready = hasGoods(state, visit.goods);
            return {words: visit.words, take: "Give", note: ready ? "" : `Short of ${goodsTally(config, visit.goods)}!`, canTake: ready, canRefuse: true};
        }
        default:
            return {words: visit.words, take: "Agree", note: "", canTake: true, canRefuse: true};
    }
}

function facePrices(world: World, customer: Customer, news: string, rivalFraction: number, rivalCustomers: number): void {
    const state = world.resources.get(ShopState);
    state.special = {...state.special, rivalFraction, rivalCustomers};
    record(world, news);
    react(customer, CustomerMood.Happy);
}

function meetInspector(world: World, customer: Customer): void {
    const config = world.resources.get(ShopConfig), people = world.resources.get(ShopPeople), state = world.resources.get(ShopState);
    const misses = goodsMissedByInspector(config, people, state).length !== NONE, gold = inspectorGoldOf(people, state, misses);
    if (misses) {
        state.gold -= gold;
        state.spentToday += gold;
        record(world, `Paid the inspector ${gold}g.`);
        playShopSound(world, config.sounds.fined);
        react(customer, CustomerMood.Sad);
        return;
    }
    state.gold += gold;
    state.earnedToday += gold;
    record(world, `The inspector is pleased: a prize of ${gold}g!`);
    playShopSound(world, config.sounds.inspectionPassed);
    react(customer, CustomerMood.Happy);
    earnInspectionGoals(world);
}

function giveToTemple(world: World, customer: Customer, visit: Visit): void {
    const people = world.resources.get(ShopPeople), state = world.resources.get(ShopState), config = world.resources.get(ShopConfig);
    state.stock = stockChangedBy(state.stock, visit.goods, GIVEN);
    raiseEveryTrust(people, state);
    if (state.regulars.some(({trust}) => trust >= people.trust.most)) earnTrustGoals(world);
    record(world, people.specials.temple.thanks, `Gave ${goodsTally(config, visit.goods)} to the temple.`);
    playShopSound(world, config.sounds.templeGift);
    react(customer, CustomerMood.Happy);
}

export function agreeWithSpecial(world: World, customer: Customer, visit: Visit): DealOutcome {
    const people = world.resources.get(ShopPeople), {peaceFraction, peaceCustomers, peaceNews} = people.specials.rival;
    if (!specialAnswersOf(world.resources.get(ShopConfig), people, world.resources.get(ShopState), visit).canTake) return DealOutcome.Impossible;
    switch (specialKindOf(people, visit.special)) {
        case SpecialKind.Inspector:
            meetInspector(world, customer);
            break;
        case SpecialKind.Rival:
            facePrices(world, customer, peaceNews, peaceFraction, peaceCustomers);
            playShopSound(world, world.resources.get(ShopConfig).sounds.rivalDeal);
            break;
        case SpecialKind.Temple:
            giveToTemple(world, customer, visit);
            break;
    }
    world.resources.get(ShopState).today.deals++;
    finishDeal(world);
    return DealOutcome.Agreed;
}

export function refuseSpecial(world: World, customer: Customer, visit: Visit): DealOutcome {
    const people = world.resources.get(ShopPeople), state = world.resources.get(ShopState), {inspector, rival} = people.specials;
    if (!specialAnswersOf(world.resources.get(ShopConfig), people, state, visit).canRefuse) return DealOutcome.Impossible;
    switch (specialKindOf(people, visit.special)) {
        case SpecialKind.Inspector: {
            const inspectorBackDay = state.day + inspector.backInDays;
            state.special = {...state.special, inspectorBackDay};
            record(world, `The inspector comes back on day ${inspectorBackDay}, and wants two of each.`, `Inspector back on day ${inspectorBackDay}.`);
            react(customer, CustomerMood.Sad);
            break;
        }
        case SpecialKind.Rival:
            facePrices(world, customer, rival.warNews, rival.warFraction, rival.warCustomers);
            react(customer, CustomerMood.Sad);
            break;
        default:
            record(world, "Gave nothing to the temple.");
            react(customer, CustomerMood.Sad);
    }
    playShopSound(world, world.resources.get(ShopConfig).sounds.walkOut);
    finishDeal(world);
    return DealOutcome.WalkedOut;
}
