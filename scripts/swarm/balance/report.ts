import {RunOutcome} from "./runTypes";
import type {RunResult} from "./runTypes";
import {countsOf, mean, P10, P50, P90, percentile, share} from "../../balance/stats";
import {augmentEffects, bossSummaries, hitsPerWave, playedRuns, WIN_WAVES_AFTER_PICK} from "./stats";

const NO_DECIMALS = 0;
const ONE_DECIMAL = 1;
const TWO_DECIMALS = 2;
const CAUSE_COLUMN = 18;
const BOSS_COLUMN = 13;
const WAVE_COLUMN = 3;
const AUGMENT_COLUMN = 18;
const NUMBER_COLUMN = 7;
const NOT_SHOWN = "-";
const COLUMN_GAP = 2;
const BOSS_CELL_EXTRA = 10;

function fixed(value: number, decimals: number): string {
    return Number.isFinite(value) ? value.toFixed(decimals) : NOT_SHOWN;
}

function signed(value: number, decimals: number): string {
    return Number.isFinite(value) ? (value >= 0 ? "+" : "") + value.toFixed(decimals) : NOT_SHOWN;
}

function column(text: string, width: number): string {
    return text.padEnd(width);
}

function number(text: string): string {
    return text.padStart(NUMBER_COLUMN);
}

export function runLine(result: RunResult): string {
    if (result.outcome === RunOutcome.Failed) return `${result.label} seed ${result.seed}: FAILED ${result.error}`;
    const augments = Object.entries(result.augments).map(([name, count]) => `${name} x${count}`).join(", ") || "none";
    const bosses = result.bosses.map(fight => `${fight.boss} w${fight.wave} ${fight.outcome} ${fixed(fight.seconds, NO_DECIMALS)}s`).join("; ") || "none";
    return `${result.label} seed ${result.seed}: wave ${result.waveReached} ${result.outcome}${result.deathCause === null ? "" : " by " + result.deathCause}, `
        + `${fixed(result.seconds, NO_DECIMALS)} s, score ${result.score}, kills ${result.kills}, augments [${augments}], bosses [${bosses}]`;
}

function causeTable(title: string, causes: readonly string[]): string[] {
    const lines = [`${title} (${causes.length}):`];
    for (const [cause, count] of countsOf(causes)) lines.push(`  ${column(cause, CAUSE_COLUMN)}${number(fixed(share(count, causes.length), NO_DECIMALS))}%  (${count})`);
    return lines;
}

function bossTable(results: readonly RunResult[]): string[] {
    const lines = ["bosses (time to kill is real seconds from spawn to the last body down):"];
    for (const boss of bossSummaries(results)) {
        lines.push(`  ${column(boss.boss, BOSS_COLUMN)} w${String(boss.wave).padEnd(WAVE_COLUMN)} reached ${number(String(boss.reached))}  killed ${number(fixed(share(boss.killed, boss.reached), NO_DECIMALS))}%`
            + `  ttk p10/p50/p90 ${fixed(percentile(boss.killSeconds, P10), NO_DECIMALS)}/${fixed(percentile(boss.killSeconds, P50), NO_DECIMALS)}/${fixed(percentile(boss.killSeconds, P90), NO_DECIMALS)} s`
            + `  lives lost ${fixed(mean(boss.livesLost), TWO_DECIMALS)}`);
    }
    return lines;
}

function augmentTable(results: readonly RunResult[], names: readonly string[]): string[] {
    const lines = [`augments (taken vs offered and not taken at the same wave; win = ${WIN_WAVES_AFTER_PICK}+ more waves):`, `  ${column("augment", AUGMENT_COLUMN)}${number("offered")}${number("taken")}${number("Δwaves")}${number("Δwin%")}`];
    for (const effect of augmentEffects(results, names)) {
        lines.push(`  ${column(effect.augment, AUGMENT_COLUMN)}${number(String(effect.offered))}${number(String(effect.taken))}${number(signed(effect.deltaWaves, TWO_DECIMALS))}${number(signed(effect.deltaWinPercent, NO_DECIMALS))}`);
    }
    return lines;
}

export function configReport(label: string, results: readonly RunResult[], augmentNames: readonly string[], withAugmentEffects: boolean): string {
    const played = playedRuns(results), waves = played.map(result => result.waveReached);
    const outcomes = countsOf(results.map(result => result.outcome)).map(([outcome, count]) => `${outcome} ${count}`).join(", ");
    const histogram = countsOf(waves.map(String)).sort((a, b) => Number(a[0]) - Number(b[0])).map(([wave, count]) => `w${wave}:${count}`).join(" ");
    const lines = [
        `== ${label}: ${results.length} runs (${outcomes})`,
        `wave reached p10/p50/p90 ${fixed(percentile(waves, P10), NO_DECIMALS)}/${fixed(percentile(waves, P50), NO_DECIMALS)}/${fixed(percentile(waves, P90), NO_DECIMALS)}, mean ${fixed(mean(waves), ONE_DECIMAL)}`,
        `  ${histogram}`,
        `hits per run reaching the wave: ${hitsPerWave(played).map(([wave, runs, rate]) => `w${wave}:${fixed(rate, TWO_DECIMALS)}(${runs})`).join(" ")}`,
        `run seconds p50 ${fixed(percentile(played.map(result => result.seconds), P50), NO_DECIMALS)}, score p50 ${fixed(percentile(played.map(result => result.score), P50), NO_DECIMALS)}`,
        ...causeTable("death causes", played.flatMap(result => result.deathCause === null ? [] : [result.deathCause])),
        ...causeTable("all hits", played.flatMap(result => result.hits.map(hit => hit.cause))),
        ...bossTable(played),
    ];
    if (withAugmentEffects) lines.push(...augmentTable(played, augmentNames));
    return lines.join("\n");
}

export function summaryTable(groups: readonly (readonly [string, readonly RunResult[]])[]): string {
    const bossNames = [...new Set(groups.flatMap(([, results]) => bossSummaries(playedRuns(results)).map(boss => boss.boss)))];
    const labelColumn = Math.max(...groups.map(([label]) => label.length)) + COLUMN_GAP;
    const header = column("configuration", labelColumn) + ["p10", "p50", "p90", "mean"].map(number).join("") + bossNames.map(name => `  ${name} kill%/ttk`).join("");
    const rows = groups.map(([label, results]) => {
        const played = playedRuns(results), waves = played.map(result => result.waveReached);
        const firstFights = bossNames.map(name => bossSummaries(played).find(boss => boss.boss === name));
        return column(label, labelColumn) + [percentile(waves, P10), percentile(waves, P50), percentile(waves, P90)].map(value => number(fixed(value, NO_DECIMALS))).join("")
            + number(fixed(mean(waves), ONE_DECIMAL))
            + firstFights.map((boss, index) => `  ${(boss === undefined ? NOT_SHOWN : `${fixed(share(boss.killed, boss.reached), NO_DECIMALS)}%/${fixed(percentile(boss.killSeconds, P50), NO_DECIMALS)}s`).padEnd(bossNames[index].length + BOSS_CELL_EXTRA)}`).join("");
    });
    return ["== summary (boss columns: first appearance)", header, ...rows].join("\n");
}
