import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SaveData} from "@jsengine/engine/saveData";
import {formatHudText} from "@jsengine/engine/ui";
import {CONFIG_FILE} from "./configFile";
import {difficultyOf} from "./runOptions";
import {isGreatSale} from "./salePopup";
import {customersPerDayOf} from "./shopEvents";
import {recordTableOf} from "./shopRecords";
import {GOALS_DOCUMENT, loadShopRecords} from "./shopSave";
import {ShopConfig, ShopGoalRule, ShopState} from "../generated/config";
import type {ShopGoal, Visit} from "../generated/config";

const NONE = 0;
const ANY_DAY = 0;

type GoalTest = (goal: ShopGoal) => boolean;

export class ShopGoals extends Resource {
    public readonly earned = new Set<string>();
    public readonly unannounced: string[] = [];
}

function withinDays(days: number, goal: ShopGoal): boolean {
    return goal.amount === ANY_DAY || days <= goal.amount;
}

function creditRecordedDeeds(world: World, goals: ShopGoals): void {
    const records = loadShopRecords(world);
    for (const goal of world.resources.get(ShopConfig).goals) {
        if (goal.rule === ShopGoalRule.Deed && recordTableOf(records, goal.difficulty ?? "").some(({days}) => withinDays(days, goal))) goals.earned.add(goal.id);
    }
}

export function shopGoalsOf(world: World): ShopGoals {
    const loaded = world.resources.tryGet(ShopGoals);
    if (loaded !== undefined) return loaded;
    const goals = world.resources.insert(new ShopGoals()), saved = world.resources.getOrCreate(SaveData).load(GOALS_DOCUMENT);
    if (saved === undefined) creditRecordedDeeds(world, goals);
    else for (const id of saved.earned) goals.earned.add(id);
    return goals;
}

export function hasEarnedGoal(world: World, id: string): boolean {
    return shopGoalsOf(world).earned.has(id);
}

export function saveShopGoals(world: World): void {
    world.resources.getOrCreate(SaveData).save(GOALS_DOCUMENT, {earned: [...shopGoalsOf(world).earned]});
}

function earnGoals(world: World, isReached: GoalTest): void {
    const goals = shopGoalsOf(world), reached = world.resources.get(ShopConfig).goals.filter(goal => !goals.earned.has(goal.id) && isReached(goal));
    if (reached.length === NONE) return;
    for (const goal of reached) {
        goals.earned.add(goal.id);
        goals.unannounced.push(goal.id);
    }
    saveShopGoals(world);
}

export function earnSaleGoals(world: World, {goods, kind: visitorKind}: Readonly<Visit>, priceGold: number): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    earnGoals(world, ({rule, amount, item, kind}) => {
        switch (rule) {
            case ShopGoalRule.GreatSale:
                return isGreatSale(config, goods, priceGold);
            case ShopGoalRule.ItemsSold:
                return state.run.itemsSold >= amount;
            case ShopGoalRule.SoldTo:
                return goods.some(each => config.items[each.item]?.name === item) && config.customerKinds[visitorKind]?.name === kind;
            default:
                return false;
        }
    });
}

export function earnRentGoals(world: World): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    earnGoals(world, ({rule, amount}) => {
        switch (rule) {
            case ShopGoalRule.RentPaid:
                return true;
            case ShopGoalRule.EveryoneBought:
                return state.today.deals >= customersPerDayOf(config, state);
            case ShopGoalRule.DayEarnings:
                return state.earnedToday >= amount;
            default:
                return false;
        }
    });
}

export function earnTrustGoals(world: World): void {
    earnGoals(world, ({rule}) => rule === ShopGoalRule.FullTrust);
}

export function earnOrderGoals(world: World): void {
    earnGoals(world, ({rule}) => rule === ShopGoalRule.OrderDelivered);
}

export function earnInspectionGoals(world: World): void {
    earnGoals(world, ({rule}) => rule === ShopGoalRule.InspectionPassed);
}

export function earnUpgradeGoals(world: World): void {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState);
    earnGoals(world, ({rule}) => rule === ShopGoalRule.EveryUpgrade && config.upgrades.every(({name}) => state.upgrades.includes(name)));
}

export function earnDeedGoals(world: World): void {
    const state = world.resources.get(ShopState), difficulty = difficultyOf(world).name;
    earnGoals(world, goal => {
        switch (goal.rule) {
            case ShopGoalRule.Deed:
                return goal.difficulty === difficulty && withinDays(state.day, goal);
            case ShopGoalRule.PlainDeed:
                return state.upgrades.length === NONE;
            default:
                return false;
        }
    });
}

export function goalDescription(goal: ShopGoal): string {
    return formatHudText(goal.description, {amount: goal.amount});
}

function requireListed(names: readonly {readonly name: string}[], nameOrUndefined: string | undefined, goal: ShopGoal, list: string): void {
    if (!names.some(({name}) => name === nameOrUndefined)) throw new Error(`${CONFIG_FILE}: goal "${goal.id}" names "${nameOrUndefined}", which is not in ${list}`);
}

export function requireValidGoals(config: ShopConfig): void {
    config.goals.forEach((goal, index) => {
        if (config.goals.findIndex(({id}) => id === goal.id) !== index) throw new Error(`${CONFIG_FILE}: goal "${goal.id}" is listed twice`);
        if (goal.rule === ShopGoalRule.Deed) requireListed(config.difficulties, goal.difficulty, goal, "difficulties");
        if (goal.rule !== ShopGoalRule.SoldTo) return;
        requireListed(config.items, goal.item, goal, "items");
        requireListed(config.customerKinds, goal.kind, goal, "customerKinds");
    });
    for (const slot of config.decorSlots) {
        if (slot.options[NONE]?.goal !== undefined || slot.options.length === NONE) throw new Error(`${CONFIG_FILE}: decor slot "${slot.name}" needs a first option without a goal`);
        for (const {name, goal} of slot.options) {
            if (goal !== undefined && !config.goals.some(({id}) => id === goal)) throw new Error(`${CONFIG_FILE}: decor option "${name}" names goal "${goal}", which is not in goals`);
        }
    }
}
