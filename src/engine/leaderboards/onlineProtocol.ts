import {jsonRecordOf} from "../online/jsonRecord";
import {onlinePath} from "../online/onlineAddress";
import {playerNameOf} from "../online/playerName";
import {LeaderboardPlayers} from "./leaderboardSettings";
import type {LeaderboardGroup, LeaderboardKey} from "./leaderboardSettings";
import {rowNameOf, teamNameOf} from "./teamName";

export const SCORES_FOLDER = "scores";
export const ONLINE_FORMAT = "jsengine-online";
export const ONLINE_VERSION = 1;
export const PLAYER_NAME_PARAMETER = "name";
export const SHOWN_LEADERBOARD_ROWS = 10;
export const MAX_SCORE_BODY_BYTES = 1024;

const LOWEST_AMOUNT = 0;
const FIRST_PLACE = 1;

export interface OnlineOffer {
    readonly format: typeof ONLINE_FORMAT;
    readonly version: number;
    readonly leaderboards: boolean;
}

export type ScoreDetails = Readonly<Record<string, number>>;

export interface ScoreAmounts {
    readonly score: number;
    readonly details: ScoreDetails;
}

export interface ScoreSubmission extends ScoreAmounts {
    readonly name: string;
}

export interface LeaderboardRow extends ScoreSubmission {
    readonly place: number;
}

export interface LeaderboardPage {
    readonly count: number;
    readonly rows: readonly LeaderboardRow[];
    readonly own?: LeaderboardRow;
}

export function onlineOfferPath(game: string): string {
    return onlinePath(game);
}

export function leaderboardPath(game: string, {group, board}: LeaderboardKey): string {
    return onlinePath(game, SCORES_FOLDER, group, board);
}

function isWholeNumber(value: unknown, min: number, max: number): value is number {
    return Number.isSafeInteger(value) && Number(value) >= min && Number(value) <= max;
}

function isAmount(value: unknown, min: number): value is number {
    return isWholeNumber(value, min, Number.MAX_SAFE_INTEGER);
}

export function onlineOfferFrom(data: unknown): OnlineOffer | undefined {
    const offer = jsonRecordOf(data);
    if (offer?.format !== ONLINE_FORMAT || offer.version !== ONLINE_VERSION || typeof offer.leaderboards !== "boolean") return undefined;
    return {format: ONLINE_FORMAT, version: ONLINE_VERSION, leaderboards: offer.leaderboards};
}

function scoreDetailsFrom(data: unknown, group: LeaderboardGroup): ScoreDetails | undefined {
    const values = jsonRecordOf(data);
    if (values === undefined || Object.keys(values).length !== group.details.length) return undefined;
    const fits = group.details.every(({id, max}) => Object.hasOwn(values, id) && isWholeNumber(values[id], LOWEST_AMOUNT, max));
    return fits ? values as ScoreDetails : undefined;
}

export function scoreAmountsFrom(data: unknown, group: LeaderboardGroup): ScoreAmounts | undefined {
    const amounts = jsonRecordOf(data), score = amounts?.score, details = scoreDetailsFrom(amounts?.details, group);
    return details === undefined || !isWholeNumber(score, group.min, group.max) ? undefined : {score, details};
}

function submissionOf(nameOrNone: string | undefined, data: unknown, group: LeaderboardGroup): ScoreSubmission | undefined {
    const amounts = scoreAmountsFrom(data, group);
    return nameOrNone === undefined || amounts === undefined ? undefined : {name: nameOrNone, ...amounts};
}

export function scoreSubmissionFrom(data: unknown, group: LeaderboardGroup): ScoreSubmission | undefined {
    const name = jsonRecordOf(data)?.name;
    return group.players !== LeaderboardPlayers.One || typeof name !== "string" ? undefined : submissionOf(playerNameOf(name), data, group);
}

export function teamSubmissionFrom(data: unknown, group: LeaderboardGroup, playerNames: readonly (string | undefined)[]): ScoreSubmission | undefined {
    return group.players === LeaderboardPlayers.Team ? submissionOf(teamNameOf(playerNames), data, group) : undefined;
}

function leaderboardRowFrom(data: unknown, group: LeaderboardGroup): LeaderboardRow | undefined {
    const row = jsonRecordOf(data), name = row?.name, place = row?.place;
    if (typeof name !== "string" || !isAmount(place, FIRST_PLACE)) return undefined;
    const submission = submissionOf(rowNameOf(group, name), data, group);
    return submission && {place, ...submission};
}

export function leaderboardPageFrom(data: unknown, group: LeaderboardGroup): LeaderboardPage | undefined {
    const page = jsonRecordOf(data);
    if (page === undefined || !isAmount(page.count, LOWEST_AMOUNT) || !Array.isArray(page.rows)) return undefined;
    const rows = page.rows.map(row => leaderboardRowFrom(row, group)).filter(row => row !== undefined).slice(LOWEST_AMOUNT, SHOWN_LEADERBOARD_ROWS);
    return {count: page.count, rows, own: leaderboardRowFrom(page.own, group)};
}
