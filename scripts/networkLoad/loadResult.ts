import {MS_PER_SECOND} from "../../src/engine/math";
import {mean, percentile, share} from "../balance/stats";
import type {BotsJoined, BotsReport, SeenTick, ServerReport} from "./loadMessages";
import type {LoadScenario} from "./loadScenario";

const P50 = 0.5;
const P95 = 0.95;
const WORST = 1;
const BYTES_PER_KB = 1024;
const BYTES_PER_MB = 1024 * BYTES_PER_KB;
const ENOUGH_TICKS_SHARE = 0.97;
const MANY_LATE_INPUTS_PERCENT = 5;
const SLOW_BOT_MS = 50;
const ONE_DECIMAL = 1;
const TWO_DECIMALS = 2;
const NO_LINES: readonly string[] = [];

export interface LoadResult {
    readonly scenario: LoadScenario;
    readonly joined: number;
    readonly joinP50Ms: number;
    readonly joinWorstMs: number;
    readonly ticksPerSecond: number;
    readonly tickMeanMs: number;
    readonly tickP95Ms: number;
    readonly tickWorstMs: number;
    readonly tickBudgetMs: number;
    readonly serverCpuPercent: number;
    readonly downKbPerSecond: number;
    readonly downP95KbPerSecond: number;
    readonly upKbPerSecond: number;
    readonly memoryMb: number;
    readonly arrivalP50Ms: number;
    readonly arrivalP95Ms: number;
    readonly shownP50Ms: number;
    readonly shownP95Ms: number;
    readonly lateInputsPercent: number;
    readonly seenGhosts: number;
    readonly privateKbPerSecond: number;
    readonly mapKbPerSecond: number;
    readonly holesPercent: number;
    readonly walkedUnitsPerSecond: number;
    readonly deferredGhosts: number;
    readonly lost: readonly string[];
    readonly worstBotLatenessMs: number;
    readonly troubles: readonly string[];
}

export function agesOf(seen: readonly SeenTick[], startedAtMs: ReadonlyMap<number, number>): number[] {
    return seen.flatMap(({tick, atMs}) => {
        const whole = Math.floor(tick), from = startedAtMs.get(whole), to = whole === tick ? from : startedAtMs.get(whole + 1);
        return from === undefined || to === undefined ? [] : [atMs - (from + (to - from) * (tick - whole))];
    });
}

function troublesOf({ticksPerSecond, lateInputsPercent, lost, worstBotLatenessMs, scenario}: Omit<LoadResult, "troubles">): string[] {
    return [
        ticksPerSecond < scenario.ticksPerSecond * ENOUGH_TICKS_SHARE ? [`only ${ticksPerSecond.toFixed(ONE_DECIMAL)} ticks a second`] : NO_LINES,
        lateInputsPercent > MANY_LATE_INPUTS_PERCENT ? [`${lateInputsPercent.toFixed(ONE_DECIMAL)}% of inputs too late`] : NO_LINES,
        lost.length > 0 ? [`${lost.length} lost, such as ${lost[0]}`] : NO_LINES,
        worstBotLatenessMs > SLOW_BOT_MS ? [`bots up to ${worstBotLatenessMs.toFixed()} ms late themselves`] : NO_LINES,
    ].flat();
}

export function loadResultOf(scenario: LoadScenario, server: ServerReport, joins: readonly BotsJoined[], bots: readonly BotsReport[]): LoadResult {
    const startedAtMs = new Map(server.tickStartedAtMs), joinMs = joins.flatMap(join => join.joinMs), ticks = server.tickDurationsMs;
    const arrivals = agesOf(bots.flatMap(report => report.arrivals), startedAtMs), shown = agesOf(bots.flatMap(report => report.shown), startedAtMs);
    const down = bots.flatMap(report => report.downBytesPerSecond), result = {
        scenario,
        joined: joinMs.length,
        joinP50Ms: percentile(joinMs, P50),
        joinWorstMs: percentile(joinMs, WORST),
        ticksPerSecond: ticks.length / server.measuredMs * MS_PER_SECOND,
        tickMeanMs: mean(ticks),
        tickP95Ms: percentile(ticks, P95),
        tickWorstMs: percentile(ticks, WORST),
        tickBudgetMs: MS_PER_SECOND / scenario.ticksPerSecond,
        serverCpuPercent: share(server.cpuMs, server.measuredMs),
        downKbPerSecond: mean(down) / BYTES_PER_KB,
        downP95KbPerSecond: percentile(down, P95) / BYTES_PER_KB,
        upKbPerSecond: mean(bots.flatMap(report => report.upBytesPerSecond)) / BYTES_PER_KB,
        memoryMb: server.residentBytes / BYTES_PER_MB,
        arrivalP50Ms: percentile(arrivals, P50),
        arrivalP95Ms: percentile(arrivals, P95),
        shownP50Ms: percentile(shown, P50),
        shownP95Ms: percentile(shown, P95),
        lateInputsPercent: server.inputs === 0 ? 0 : share(server.lateInputs, server.inputs),
        privateKbPerSecond: mean(bots.flatMap(report => report.privateBytesPerSecond)) / BYTES_PER_KB,
        mapKbPerSecond: mean(bots.flatMap(report => report.mapBytesPerSecond)) / BYTES_PER_KB,
        walkedUnitsPerSecond: mean(bots.flatMap(report => report.walkedUnitsPerSecond)),
        holesPercent: share(bots.reduce((sum, {viewsWithHoles}) => sum + viewsWithHoles, 0), Math.max(1, bots.reduce((sum, {views}) => sum + views, 0))),
        seenGhosts: mean(bots.flatMap(report => report.seenGhosts)),
        deferredGhosts: server.deferredGhosts,
        lost: bots.flatMap(report => report.lostConnections),
        worstBotLatenessMs: Math.max(...bots.map(report => report.worstBotLatenessMs)),
    };
    return {...result, troubles: troublesOf(result)};
}

const COLUMNS: readonly (readonly [title: string, text: (result: LoadResult) => string])[] = [
    ["players", ({joined, scenario}) => joined === scenario.players ? `${joined}` : `${joined} of ${scenario.players}`],
    ["where", ({scenario}) => scenario.place],
    ["ticks/s", ({ticksPerSecond}) => ticksPerSecond.toFixed(ONE_DECIMAL)],
    ["tick mean / p95 / worst ms", ({tickMeanMs, tickP95Ms, tickWorstMs}) => [tickMeanMs, tickP95Ms, tickWorstMs].map(ms => ms.toFixed(TWO_DECIMALS)).join(" / ")],
    ["budget ms", ({tickBudgetMs}) => tickBudgetMs.toFixed(ONE_DECIMAL)],
    ["server CPU %", ({serverCpuPercent}) => serverCpuPercent.toFixed()],
    ["down KB/s mean (p95)", ({downKbPerSecond, downP95KbPerSecond}) => `${downKbPerSecond.toFixed(ONE_DECIMAL)} (${downP95KbPerSecond.toFixed(ONE_DECIMAL)})`],
    ["up KB/s", ({upKbPerSecond}) => upKbPerSecond.toFixed(TWO_DECIMALS)],
    ["memory MB", ({memoryMb}) => memoryMb.toFixed()],
    ["join p50 / worst ms", ({joinP50Ms, joinWorstMs}) => `${joinP50Ms.toFixed()} / ${joinWorstMs.toFixed()}`],
    ["arrival age p50 / p95 ms", ({arrivalP50Ms, arrivalP95Ms}) => `${arrivalP50Ms.toFixed()} / ${arrivalP95Ms.toFixed()}`],
    ["shown age p50 / p95 ms", ({shownP50Ms, shownP95Ms}) => `${shownP50Ms.toFixed()} / ${shownP95Ms.toFixed()}`],
    ["late inputs %", ({lateInputsPercent}) => lateInputsPercent.toFixed(ONE_DECIMAL)],
    ["private KB/s", ({privateKbPerSecond}) => privateKbPerSecond.toFixed(TWO_DECIMALS)],
    ["map KB/s", ({mapKbPerSecond}) => mapKbPerSecond.toFixed(TWO_DECIMALS)],
    ["walked units/s", ({walkedUnitsPerSecond}) => walkedUnitsPerSecond.toFixed(ONE_DECIMAL)],
    ["views with holes %", ({holesPercent}) => holesPercent.toFixed(TWO_DECIMALS)],
    ["things seen", ({seenGhosts}) => seenGhosts.toFixed()],
    ["trouble", ({troubles}) => troubles.join("; ")],
];

function tableRow(cells: readonly string[]): string {
    return `| ${cells.join(" | ")} |`;
}

export const TABLE_HEAD = `${tableRow(COLUMNS.map(([title]) => title))}\n${tableRow(COLUMNS.map(() => "---"))}`;

export function tableRowOf(result: LoadResult): string {
    return tableRow(COLUMNS.map(([, text]) => text(result)));
}
