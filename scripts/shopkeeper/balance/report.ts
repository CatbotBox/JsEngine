import {THINKING_SECONDS} from "./playTime";
import type {RunResult} from "./runTypes";
import {groupSummaryOf} from "./stats";
import type {Spread} from "./stats";

const NO_DECIMALS = 0;
const ONE_DECIMAL = 1;
const NOT_SHOWN = "-";
const CELL = 7;
const WIDE_CELL = 13;
const COLUMN_GAP = 2;
const UPGRADE_HEADING = "upgrade";
const LINE_BREAK = "\n";
const NO_FAILURES = 0;

type LabelledRuns = readonly [label: string, runs: readonly RunResult[]];

function fixed(value: number, decimals: number): string {
    return Number.isFinite(value) ? value.toFixed(decimals) : NOT_SHOWN;
}

function spreadText({p10, p50, p90}: Spread): string {
    return Number.isFinite(p50) ? [p10, p50, p90].map(value => fixed(value, NO_DECIMALS)).join("/") : NOT_SHOWN;
}

function cell(text: string, width: number = CELL): string {
    return text.padStart(width);
}

export function runLine(run: RunResult): string {
    if (run.error !== null) return `${run.label} seed ${run.seed}: FAILED ${run.error}`;
    const {customers, sales, asks, walkOuts, missed} = run.counts, upgrades = run.upgrades.map(({name, day}) => `${name} d${day}`).join(", ");
    return `${run.label} seed ${run.seed}: ${run.outcome} on day ${run.days} (${fixed(run.minutes, ONE_DECIMAL)} min), ${sales}/${customers} sold, ${asks} asks, ${walkOuts} walked out, ${missed} missed [${upgrades}]`;
}

export function timeAssumption(): string {
    const {customer, ask, restock, evening, morning, upgrade} = THINKING_SECONDS;
    return `minutes count the walk in and out at the configured speed, ${customer} s of reading per customer, ${ask} s per ask, ${restock} s per restock, ${evening} s per evening, ${morning} s per morning and ${upgrade} s per upgrade`;
}

export function summaryTable(groups: readonly LabelledRuns[]): string {
    const labelColumn = Math.max(...groups.map(([label]) => label.length)) + COLUMN_GAP;
    const header = "configuration".padEnd(labelColumn) + cell("runs") + cell("won%") + cell("bust%") + cell("other") + cell("deed day", WIDE_CELL) + cell("bust day", WIDE_CELL) + cell("minutes", WIDE_CELL)
        + cell("sold%") + cell("upgr.") + cell("del/d") + cell("del g") + cell("1 ask%");
    const rows = groups.map(([label, runs]) => {
        const summary = groupSummaryOf(runs);
        return label.padEnd(labelColumn) + cell(String(summary.runs)) + cell(fixed(summary.wonPercent, NO_DECIMALS)) + cell(fixed(summary.bankruptPercent, NO_DECIMALS)) + cell(String(summary.timedOut + summary.failed))
            + cell(spreadText(summary.daysToDeed), WIDE_CELL) + cell(spreadText(summary.daysToBankruptcy), WIDE_CELL) + cell(spreadText(summary.minutesToDeed), WIDE_CELL)
            + cell(fixed(summary.salesPercent, NO_DECIMALS)) + cell(fixed(summary.upgradesBought, ONE_DECIMAL)) + cell(fixed(summary.deliveriesPerDay, ONE_DECIMAL)) + cell(fixed(summary.deliveryGoldPerDay, ONE_DECIMAL)) + cell(fixed(summary.askedOncePercent, NO_DECIMALS));
    });
    return ["== summary (days and minutes: p10/median/p90; deliveries and their extra gold: a day)", header, ...rows].join(LINE_BREAK);
}

export function goalReport(groups: readonly LabelledRuns[]): string {
    const rows = groups.map(([label, runs]) => `${label}: ${groupSummaryOf(runs).goals.map(({id, reachedPercent}) => `${id} ${fixed(reachedPercent, NO_DECIMALS)}%`).join(", ")}`);
    return ["== goals (share of runs that reached each)", ...rows].join(LINE_BREAK);
}

export function fairReport(groups: readonly LabelledRuns[]): string {
    const rows = groups.map(([label, runs]) => `${label}: ${groupSummaryOf(runs).lots.map(({crowd, item, lots, soldPercent, soldGold}) => `${crowd} ${item} ${lots} ${fixed(soldPercent, NO_DECIMALS)}% ${fixed(soldGold, NO_DECIMALS)}g`).join(", ")}`);
    return ["== town fair (lots by crowd and item, share sold, gold for a sold one)", ...rows].join(LINE_BREAK);
}

export function formReport(groups: readonly LabelledRuns[]): string {
    const rows = groups.map(([label, runs]) => `${label}: ${groupSummaryOf(runs).forms.map(({form, visitPercent, goldPerVisit}) => `${form} ${fixed(visitPercent, NO_DECIMALS)}% ${fixed(goldPerVisit, ONE_DECIMAL)}g`).join(", ")}`);
    return ["== visits (share of all visits, gold gained by one)", ...rows].join(LINE_BREAK);
}

export function upgradeReport([label, runs]: LabelledRuns): string {
    const {upgrades, failed} = groupSummaryOf(runs);
    const nameColumn = Math.max(UPGRADE_HEADING.length, ...upgrades.map(({name}) => name.length)) + COLUMN_GAP;
    const rows = upgrades.map(({name, boughtPercent, firstPercent, dayP50}) => `${name.padEnd(nameColumn)}${cell(fixed(boughtPercent, NO_DECIMALS))}${cell(fixed(firstPercent, NO_DECIMALS))}${cell(fixed(dayP50, NO_DECIMALS))}`);
    const failures = failed === NO_FAILURES ? [] : [`${failed} runs failed: ${runs.find(run => run.error !== null)?.error}`];
    return [`== ${label}`, `${UPGRADE_HEADING.padEnd(nameColumn)}${cell("bought%")}${cell("first%")}${cell("day")}`, ...rows, ...failures].join(LINE_BREAK);
}
