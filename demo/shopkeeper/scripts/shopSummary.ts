import type {World} from "@jsengine/engine/core";
import {hintTextFor} from "@jsengine/engine/input";
import type {InputDevice} from "@jsengine/engine/input";
import type {TextColor} from "@jsengine/engine/rendering";
import {NOT_RANKED} from "@jsengine/engine/saveData";
import {difficultyOf} from "./runOptions";
import {FIRST_RANK} from "./shopRecords";
import {NO_ITEM, unitsIn} from "./goods";
import {readyUnitsOf} from "./peopleNotes";
import {rumourLineOf} from "./rumours";
import {eventOf} from "./shopEvents";
import {daysText, itemName, NO_RECORD, profitToday, rentDueOn, signedGold} from "./shopRules";
import {availableUpgradesOf, ownedUpgradesOf} from "./shopUpgrades";
import {specialToday} from "./specialDays";
import {fairResultLineOf} from "./townFair";
import {ShopConfig, ShopPeople, ShopPhase, ShopState} from "../generated/resources";
import type {DayNotes, Difficulty, RunTotals} from "../generated/resources";

const RANK_NUMBER_OFFSET = 1;
const PERCENT = 100;
const NONE = 0;
const NEXT_DAY = 1;
const ONE_ORDER = 1;
const LINE_BREAK = "\n";
const UPGRADE_COLUMN_GAP = "  ";
const FIGURE_SPACE = "\u2007";

export interface DaySummary {
    readonly title: string;
    readonly text: string;
    readonly buttonLabel: string;
}

export interface SummaryRow {
    readonly choice: number;
    readonly text: string;
    readonly available: boolean;
    readonly foreground: TextColor | undefined;
}

export interface TodayNews {
    readonly title: string;
    readonly text: string;
}

function bestDaysPart(state: ShopState): string {
    return state.bestDays === NO_RECORD ? "" : `   Best: ${daysText(state.bestDays)}`;
}

function rankLine(state: ShopState, difficulty: Difficulty, tableSize: number): string {
    if (state.recordRank === NOT_RANKED) return `Not in the ${difficulty.name} top ${tableSize}${bestDaysPart(state)}`;
    const rank = `Rank #${state.recordRank + RANK_NUMBER_OFFSET} on ${difficulty.name}`;
    return state.recordRank === FIRST_RANK ? `${rank}   New best!` : `${rank}${bestDaysPart(state)}`;
}

function rumourPart(world: World): string {
    const line = rumourLineOf(world.resources.get(ShopConfig), world.resources.get(ShopPeople), world.resources.get(ShopState));
    return line === "" ? "" : `   ${line}`;
}

function fairPart(world: World): string {
    const {lot} = world.resources.get(ShopState).fair;
    return lot === undefined ? "" : `${LINE_BREAK}${fairResultLineOf(world.resources.get(ShopConfig), world.resources.get(ShopPeople), lot)}`;
}

function saleText({bestItem, bestGold}: DayNotes | RunTotals): string {
    return bestGold === NONE ? "none" : `${bestItem} ${bestGold}g`;
}

function runLine(state: ShopState): string {
    return `Items sold: ${state.run.itemsSold}   Best sale: ${saleText(state.run)}`;
}

export function daySummaryOf(world: World): DaySummary {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState), difficulty = difficultyOf(world);
    if (state.phase === ShopPhase.Bankrupt) {
        return {
            title: `Day ${state.day}: bankrupt (${difficulty.name})`,
            text: `Rent due: ${rentDueOn(difficulty, state.day)}g   Gold: ${state.gold}g\nYou kept the shop open for ${daysText(state.day)}.\n\n${runLine(state)}`,
            buttonLabel: " Start a new shop ",
        };
    }
    if (state.phase === ShopPhase.Won) {
        return {
            title: `Day ${state.day}: the shop is yours! (${difficulty.name})`,
            text: `You bought the deed (${difficulty.deedGold}g) in ${daysText(state.day)}.\nGold left: ${state.gold}g   ${rankLine(state, difficulty, config.recordsPerDifficulty)}\n\n${runLine(state)}`,
            buttonLabel: " Start a new shop ",
        };
    }
    const takings = `Sales: ${state.salesToday}   Earned: ${state.earnedToday}g   Restocking: ${state.spentToday}g`;
    return {
        title: `Day ${state.day} is over (${difficulty.name})`,
        text: `${takings}   Profit: ${signedGold(profitToday(state))}g\nBest sale: ${saleText(state.today)}   Rent paid: ${state.rentPaid}g   Tomorrow's rent: ${rentDueOn(difficulty, state.day + NEXT_DAY)}g\nDeed: ${state.gold}/${difficulty.deedGold}g${rumourPart(world)}${fairPart(world)}`,
        buttonLabel: " Open the next day ",
    };
}

function widestOf(texts: readonly string[]): number {
    return texts.reduce((widest, text) => Math.max(widest, text.length), NONE);
}

export function alignedGold(costs: readonly number[]): string[] {
    const texts = costs.map(cost => `${cost}g`), columns = widestOf(texts);
    return texts.map(text => text.padStart(columns, FIGURE_SPACE));
}

export function upgradeRowsOf(config: ShopConfig, state: ShopState): SummaryRow[] {
    const costs = alignedGold(config.upgrades.map(({cost}) => cost));
    return availableUpgradesOf(config, state).map(upgrade => {
        const {name, cost, description} = config.upgrades[upgrade];
        return {choice: upgrade, text: ` ${costs[upgrade]}${UPGRADE_COLUMN_GAP}${name}: ${description}`, available: state.gold >= cost, foreground: undefined};
    });
}

export function upgradesTitleOf(config: ShopConfig, state: ShopState, device: InputDevice): string {
    return availableUpgradesOf(config, state).length === NONE ? "Every upgrade is yours." : hintTextFor(config.hints.upgrades, device);
}

export function ownedLineOf(config: ShopConfig, state: ShopState): string {
    const owned = ownedUpgradesOf(config, state).map(upgrade => upgrade.name);
    return owned.length === NONE ? "Owned: none yet" : `Owned: ${owned.join(", ")}`;
}

function percentOf(fraction: number): number {
    return Math.round(fraction * PERCENT);
}

export function todayNewsOf(world: World): TodayNews | undefined {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState), event = eventOf(config, state), special = specialToday(world.resources.get(ShopPeople), state);
    const title = special?.title ?? event?.name, text = special?.rule ?? event?.description;
    if (title === undefined || text === undefined || state.phase === ShopPhase.Morning) return undefined;
    const lines = [text];
    if (state.demandItem !== NO_ITEM) lines.push(`Wanted: ${itemName(world, state.demandItem)} +${percentOf(config.demandPriceFraction)}%`);
    const ready = state.orders.map(({goods}) => `${readyUnitsOf(state, goods)}/${unitsIn(goods)}`);
    if (ready.length === ONE_ORDER) lines.push(`Order day ${state.orders[NONE].dueDay}: ${ready.join()}`);
    if (ready.length > ONE_ORDER) lines.push(`Orders: ${ready.join(", ")}`);
    return {title, text: lines.join(LINE_BREAK)};
}
