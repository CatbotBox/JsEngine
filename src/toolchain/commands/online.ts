import {CliError, EXIT_FAILURE, EXIT_SUCCESS, parseArguments, usageError} from "../cliArguments";
import {LastingWorldState} from "../online/worlds/lastingWorld";
import type {LastingWorldStatus} from "../online/worlds/lastingWorld";
import {askRunningSite, MAX_NOTICE_SECONDS, WorldOrder} from "../online/worlds/worldControl";
import type {CommandResult} from "./command";
import {ONLINE_DATA_OPTION, onlineDataFolderOf} from "./onlineData";

const COMMAND = "online";
const NOTICE_OPTION = "in";
const JSON_OPTION = "json";
const OPTIONS = {[ONLINE_DATA_OPTION]: {kind: "value"}, [NOTICE_OPTION]: {kind: "value"}, [JSON_OPTION]: {kind: "flag"}} as const;
const ORDERS: readonly string[] = Object.values(WorldOrder);
const MOST_ARGUMENTS = 2;
const WHOLE_NUMBER = /^\d+$/;
const NO_NOTICE = "0";
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const BYTES_PER_MB = 1024 * 1024;
const ONE_DECIMAL = 1;

function orderOf(text: string | undefined): WorldOrder {
    const order = Object.values(WorldOrder).find(each => each === (text ?? WorldOrder.Status));
    if (order === undefined) throw usageError(`jsengine ${COMMAND} needs one of ${ORDERS.join(", ")} first; got "${text}"`);
    return order;
}

function noticeSecondsOf(text: string): number {
    const seconds = WHOLE_NUMBER.test(text) ? Number(text) : Number.NaN;
    if (!(seconds <= MAX_NOTICE_SECONDS)) throw usageError(`--${NOTICE_OPTION} is a whole number of seconds up to ${MAX_NOTICE_SECONDS}; got "${text}"`);
    return seconds;
}

function durationText(ms: number): string {
    const seconds = Math.floor(ms / MS_PER_SECOND), minutes = Math.floor(seconds / SECONDS_PER_MINUTE), hours = Math.floor(minutes / MINUTES_PER_HOUR);
    if (hours > 0) return `${hours} h ${minutes % MINUTES_PER_HOUR} min`;
    return minutes > 0 ? `${minutes} min` : `${seconds} s`;
}

export function problemsOf({healthOrNull: health, state}: LastingWorldStatus): readonly string[] {
    return [
        ...(state === LastingWorldState.Running ? [] : [`it is ${state}`]),
        ...(health?.isOverloaded === true ? ["IT IS OVERLOADED"] : []),
        ...(health === null || health.saveFailureOrNull === null ? [] : [`IT IS NOT BEING SAVED: ${health.saveFailureOrNull} (${health.waitingRecords} records wait)`]),
        ...(health === null || health.saveProblemOrNull === null ? [] : [health.saveProblemOrNull]),
    ];
}

export function statusLines(status: LastingWorldStatus): readonly string[] {
    const {game, state, maxPlayers, runningMs, crashes, lastProblemOrNull, hasNewerFiles, residentBytesOrNull: bytes, healthOrNull: health} = status;
    const parts = [
        ...(state === LastingWorldState.Running ? [`running ${durationText(runningMs)}`] : [state]),
        ...(health === null ? [] : [
            `${health.players} of ${maxPlayers} players`,
            `${health.ticksPerSecond.toFixed(0)} ticks/s of ${health.tickMs.toFixed(ONE_DECIMAL)} ms, longest ${health.longestFrameMs.toFixed(ONE_DECIMAL)} ms`,
            health.msSinceSavedOrNull === null ? "saves nothing" : `saved ${(health.msSinceSavedOrNull / MS_PER_SECOND).toFixed(ONE_DECIMAL)} s ago`,
        ]),
        ...(bytes === null ? [] : [`${Math.round(bytes / BYTES_PER_MB)} MB`]),
        ...(crashes === 0 ? [] : [`${crashes} crashes, the last: ${lastProblemOrNull}`]),
        ...(hasNewerFiles ? ["its files on the disk are newer: restart it"] : []),
    ];
    return [`${game}: ${parts.join(", ")}`, ...problemsOf(status).map(problem => `  ${problem}`)];
}

export async function onlineCommand(args: readonly string[]): Promise<CommandResult> {
    const {positionals, options} = parseArguments(COMMAND, args, OPTIONS), [orderText, game] = positionals, order = orderOf(orderText);
    if (positionals.length > MOST_ARGUMENTS) throw usageError(`jsengine ${COMMAND} ${order} takes one game at most`);
    if (order === WorldOrder.Status && options.has(NOTICE_OPTION)) throw usageError(`--${NOTICE_OPTION} applies to ${WorldOrder.Restart} and ${WorldOrder.Stop} only; drop it`);
    const worlds = await askRunningSite(onlineDataFolderOf(options), {order, gameOrNull: game ?? null, inSeconds: noticeSecondsOf(options.value(NOTICE_OPTION) ?? NO_NOTICE)});
    if (worlds.length === 0) throw new CliError("the site has no lasting world");
    console.log(options.flag(JSON_OPTION) ? JSON.stringify(worlds) : worlds.flatMap(statusLines).join("\n"));
    return order === WorldOrder.Status && worlds.some(world => problemsOf(world).length > 0) ? EXIT_FAILURE : EXIT_SUCCESS;
}
