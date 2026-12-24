import {mean, P10, P50, P90, percentile, share} from "../../balance/stats";
import {RunOutcome} from "./runTypes";
import type {AuctionedLot, RunResult} from "./runTypes";

export interface Spread {
    readonly p10: number;
    readonly p50: number;
    readonly p90: number;
}

export interface UpgradeSummary {
    readonly name: string;
    readonly boughtPercent: number;
    readonly firstPercent: number;
    readonly dayP50: number;
}

export interface GoalSummary {
    readonly id: string;
    readonly reachedPercent: number;
}

export interface LotSummary {
    readonly crowd: string;
    readonly item: string;
    readonly lots: number;
    readonly soldPercent: number;
    readonly soldGold: number;
}

export interface FormSummary {
    readonly form: string;
    readonly visitPercent: number;
    readonly goldPerVisit: number;
}

export interface GroupSummary {
    readonly runs: number;
    readonly failed: number;
    readonly wonPercent: number;
    readonly bankruptPercent: number;
    readonly timedOut: number;
    readonly daysToDeed: Spread;
    readonly daysToBankruptcy: Spread;
    readonly minutesToDeed: Spread;
    readonly upgradesBought: number;
    readonly salesPercent: number;
    readonly deliveriesPerDay: number;
    readonly deliveryGoldPerDay: number;
    readonly askedOncePercent: number;
    readonly forms: readonly FormSummary[];
    readonly upgrades: readonly UpgradeSummary[];
    readonly goals: readonly GoalSummary[];
    readonly lots: readonly LotSummary[];
}

const FIRST = 0;

function spreadOf(values: readonly number[]): Spread {
    return {p10: percentile(values, P10), p50: percentile(values, P50), p90: percentile(values, P90)};
}

function sum(values: readonly number[]): number {
    return values.reduce((total, value) => total + value, 0);
}

function upgradeSummaryOf(name: string, played: readonly RunResult[]): UpgradeSummary {
    const days = played.flatMap(run => run.upgrades.filter(upgrade => upgrade.name === name).map(upgrade => upgrade.day));
    const first = played.filter(run => run.upgrades[FIRST]?.name === name).length;
    return {name, boughtPercent: share(days.length, played.length), firstPercent: share(first, played.length), dayP50: percentile(days, P50)};
}

function goalSummariesOf(played: readonly RunResult[]): GoalSummary[] {
    return [...new Set(played.flatMap(run => run.goals))].map(id => ({id, reachedPercent: share(played.filter(run => run.goals.includes(id)).length, played.length)}));
}

function formSummariesOf(played: readonly RunResult[]): FormSummary[] {
    const visits = sum(played.map(run => run.counts.customers));
    return [...new Set(played.flatMap(run => Object.keys(run.forms)))].map(form => {
        const counts = played.map(run => run.forms[form]).filter(count => count !== undefined), formVisits = sum(counts.map(count => count.visits));
        return {form, visitPercent: share(formVisits, visits), goldPerVisit: sum(counts.map(({gold}) => gold)) / formVisits};
    });
}

function lotSummariesOf(played: readonly RunResult[]): LotSummary[] {
    const lots = new Map<string, AuctionedLot[]>();
    for (const lot of played.flatMap(run => run.lots)) lots.set(`${lot.crowd} ${lot.item}`, [...lots.get(`${lot.crowd} ${lot.item}`) ?? [], lot]);
    return [...lots.values()].map(alike => {
        const [{crowd, item}] = alike, sold = alike.filter(lot => lot.sold);
        return {crowd, item, lots: alike.length, soldPercent: share(sold.length, alike.length), soldGold: mean(sold.map(({gold}) => gold))};
    }).sort((left, right) => left.crowd.localeCompare(right.crowd) || right.lots - left.lots);
}

export function groupSummaryOf(results: readonly RunResult[]): GroupSummary {
    const played = results.filter(run => run.outcome !== RunOutcome.Failed), won = played.filter(run => run.outcome === RunOutcome.Won), bankrupt = played.filter(run => run.outcome === RunOutcome.Bankrupt);
    const daysPlayed = sum(played.map(run => run.days)), names = [...new Set(played.flatMap(run => run.upgrades.map(upgrade => upgrade.name)))];
    return {
        runs: results.length, failed: results.length - played.length, wonPercent: share(won.length, played.length), bankruptPercent: share(bankrupt.length, played.length),
        timedOut: played.length - won.length - bankrupt.length, daysToDeed: spreadOf(won.map(run => run.days)), daysToBankruptcy: spreadOf(bankrupt.map(run => run.days)),
        minutesToDeed: spreadOf(won.map(run => run.minutes)), upgradesBought: mean(played.map(run => run.upgrades.length)),
        salesPercent: share(sum(played.map(run => run.counts.sales)), sum(played.map(run => run.counts.customers))),
        deliveriesPerDay: sum(played.map(run => run.counts.deliveries)) / daysPlayed, deliveryGoldPerDay: sum(played.map(run => run.counts.deliveryGold)) / daysPlayed,
        askedOncePercent: share(sum(played.map(run => run.counts.askedOnce)), sum(played.map(run => run.counts.customers))), forms: formSummariesOf(played),
        upgrades: names.map(name => upgradeSummaryOf(name, played)).sort((left, right) => left.dayP50 - right.dayP50 || right.boughtPercent - left.boughtPercent),
        goals: goalSummariesOf(played), lots: lotSummariesOf(played),
    };
}
