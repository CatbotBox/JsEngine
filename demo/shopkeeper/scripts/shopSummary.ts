import type {World} from "@jsengine/engine/core";
import {difficultyOf} from "./runOptions";
import {FIRST_RANK, NOT_RANKED} from "./shopRecords";
import {eventOf, NO_ITEM} from "./shopEvents";
import {daysText, itemName, NO_RECORD, profitToday, rentDueOn, signedGold} from "./shopRules";
import {availableUpgradesOf, ownedUpgradesOf} from "./shopUpgrades";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";
import type {Difficulty} from "../generated/config";

const RANK_NUMBER_OFFSET = 1;
const PERCENT = 100;
const NONE = 0;
const LINE_BREAK = "\n";
const UPGRADE_COLUMN_GAP = "  ";
const FIGURE_SPACE = "\u2007";

export interface DaySummary {
    readonly title: string;
    readonly text: string;
    readonly buttonLabel: string;
    readonly startsOver: boolean;
}

export interface UpgradeRow {
    readonly upgrade: number;
    readonly text: string;
    readonly affordable: boolean;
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

function todayPart(config: ShopConfig, state: ShopState): string {
    const event = eventOf(config, state);
    return event === undefined ? "" : `   Today: ${event.name}`;
}

export function daySummaryOf(world: World): DaySummary {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState), difficulty = difficultyOf(world);
    const takings = `Sales: ${state.salesToday}   Earned: ${state.earnedToday}g   Restocking: ${state.spentToday}g`;
    if (state.phase === ShopPhase.Bankrupt) {
        return {
            title: `Day ${state.day}: bankrupt (${difficulty.name})`,
            text: `${takings}\nRent due: ${rentDueOn(difficulty, state.day)}g   Gold: ${state.gold}g`,
            buttonLabel: " Start a new shop ",
            startsOver: true,
        };
    }
    if (state.phase === ShopPhase.Won) {
        return {
            title: `Day ${state.day}: the shop is yours! (${difficulty.name})`,
            text: `You bought the deed (${difficulty.deedGold}g) in ${daysText(state.day)}.\nGold left: ${state.gold}g   ${rankLine(state, difficulty, config.recordsPerDifficulty)}\n\n${takings}\nRent paid: ${state.rentPaid}g   Profit: ${signedGold(profitToday(state))}g`,
            buttonLabel: " Start a new shop ",
            startsOver: true,
        };
    }
    return {
        title: `Day ${state.day} is over (${difficulty.name})`,
        text: `${takings}\nRent paid: ${state.rentPaid}g   Profit: ${signedGold(profitToday(state))}g   Gold left: ${state.gold}g\nDeed: ${state.gold}/${difficulty.deedGold}g, ${difficulty.deedGold - state.gold}g to go${todayPart(config, state)}`,
        buttonLabel: " Open the next day ",
        startsOver: false,
    };
}

function widestOf(texts: readonly string[]): number {
    return texts.reduce((widest, text) => Math.max(widest, text.length), NONE);
}

export function upgradeRowsOf(config: ShopConfig, state: ShopState): UpgradeRow[] {
    const costColumns = widestOf(config.upgrades.map(upgrade => `${upgrade.cost}g`));
    return availableUpgradesOf(config, state).map(upgrade => {
        const {name, cost, description} = config.upgrades[upgrade];
        const text = ` ${`${cost}g`.padStart(costColumns, FIGURE_SPACE)}${UPGRADE_COLUMN_GAP}${name}: ${description}`;
        return {upgrade, text, affordable: state.gold >= cost};
    });
}

export function upgradesTitleOf(config: ShopConfig, state: ShopState): string {
    return availableUpgradesOf(config, state).length === NONE ? "Every upgrade is yours." : "Spend on upgrades, or save for the deed:";
}

export function ownedLineOf(config: ShopConfig, state: ShopState): string {
    const owned = ownedUpgradesOf(config, state).map(upgrade => upgrade.name);
    return owned.length === NONE ? "Owned: none yet" : `Owned: ${owned.join(", ")}`;
}

function percentOf(fraction: number): number {
    return Math.round(fraction * PERCENT);
}

export function todayNewsOf(world: World): TodayNews | undefined {
    const config = world.resources.get(ShopConfig), state = world.resources.get(ShopState), event = eventOf(config, state);
    if (event === undefined) return undefined;
    const lines = [event.description];
    if (state.demandItem !== NO_ITEM) lines.push(`Wanted: ${itemName(world, state.demandItem)} +${percentOf(config.demandPriceFraction)}%`);
    if (state.shortageItem !== NO_ITEM) lines.push(`Restock ${itemName(world, state.shortageItem)} +${percentOf(event.shortageCostFraction)}%`);
    return {title: event.name, text: lines.join(LINE_BREAK)};
}
