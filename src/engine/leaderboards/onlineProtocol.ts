import type {LeaderboardGroup, LeaderboardKey} from "./leaderboardSettings";
import {playerNameOf} from "./playerName";

export const ONLINE_FOLDER = "__online";
export const SCORES_FOLDER = "scores";
export const ONLINE_FORMAT = "jsengine-online";
export const ONLINE_VERSION = 1;
export const PLAYER_NAME_PARAMETER = "name";
export const SHOWN_LEADERBOARD_ROWS = 10;
export const MAX_SCORE_BODY_BYTES = 1024;
export const JSON_CONTENT_TYPE = "application/json";

const PATH_SEPARATOR = "/";
const LOWEST_AMOUNT = 0;
const FIRST_PLACE = 1;

export interface OnlineOffer {
    readonly format: typeof ONLINE_FORMAT;
    readonly version: number;
    readonly leaderboards: boolean;
}

export type ScoreDetails = Readonly<Record<string, number>>;

export interface ScoreSubmission {
    readonly name: string;
    readonly score: number;
    readonly details: ScoreDetails;
}

export interface LeaderboardRow extends ScoreSubmission {
    readonly place: number;
}

export interface LeaderboardPage {
    readonly count: number;
    readonly rows: readonly LeaderboardRow[];
    readonly own?: LeaderboardRow;
}

type JsonRecord = Readonly<Record<string, unknown>>;

export function onlineOfferPath(game: string): string {
    return [ONLINE_FOLDER, game].join(PATH_SEPARATOR);
}

export function leaderboardPath(game: string, {group, board}: LeaderboardKey): string {
    return [ONLINE_FOLDER, game, SCORES_FOLDER, group, board].join(PATH_SEPARATOR);
}

function recordOf(data: unknown): JsonRecord | undefined {
    return typeof data === "object" && data !== null && !Array.isArray(data) ? data as JsonRecord : undefined;
}

function isWholeNumber(value: unknown, min: number, max: number): value is number {
    return Number.isSafeInteger(value) && Number(value) >= min && Number(value) <= max;
}

function isAmount(value: unknown, min: number): value is number {
    return isWholeNumber(value, min, Number.MAX_SAFE_INTEGER);
}

export function onlineOfferFrom(data: unknown): OnlineOffer | undefined {
    const offer = recordOf(data);
    if (offer?.format !== ONLINE_FORMAT || offer.version !== ONLINE_VERSION || typeof offer.leaderboards !== "boolean") return undefined;
    return {format: ONLINE_FORMAT, version: ONLINE_VERSION, leaderboards: offer.leaderboards};
}

function scoreDetailsFrom(data: unknown, group: LeaderboardGroup): ScoreDetails | undefined {
    const values = recordOf(data);
    if (values === undefined || Object.keys(values).length !== group.details.length) return undefined;
    const fits = group.details.every(({id, max}) => Object.hasOwn(values, id) && isWholeNumber(values[id], LOWEST_AMOUNT, max));
    return fits ? values as ScoreDetails : undefined;
}

export function scoreSubmissionFrom(data: unknown, group: LeaderboardGroup): ScoreSubmission | undefined {
    const submission = recordOf(data);
    if (submission === undefined || typeof submission.name !== "string") return undefined;
    const name = playerNameOf(submission.name), {score} = submission, details = scoreDetailsFrom(submission.details, group);
    return name === undefined || details === undefined || !isWholeNumber(score, group.min, group.max) ? undefined : {name, score, details};
}

function leaderboardRowFrom(data: unknown, group: LeaderboardGroup): LeaderboardRow | undefined {
    const submission = scoreSubmissionFrom(data, group), place = recordOf(data)?.place;
    return submission === undefined || !isAmount(place, FIRST_PLACE) ? undefined : {place, ...submission};
}

export function leaderboardPageFrom(data: unknown, group: LeaderboardGroup): LeaderboardPage | undefined {
    const page = recordOf(data);
    if (page === undefined || !isAmount(page.count, LOWEST_AMOUNT) || !Array.isArray(page.rows)) return undefined;
    const rows = page.rows.map(row => leaderboardRowFrom(row, group)).filter(row => row !== undefined).slice(LOWEST_AMOUNT, SHOWN_LEADERBOARD_ROWS);
    return {count: page.count, rows, own: leaderboardRowFrom(page.own, group)};
}
