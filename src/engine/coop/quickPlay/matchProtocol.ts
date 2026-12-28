import {jsonRecordOf} from "../../online/jsonRecord";
import {onlinePath} from "../../online/onlineAddress";
import {playerNameOf} from "../../online/playerName";

export const MATCHES_FOLDER = "matches";
export const MATCH_PLAY_FOLDER = "play";
export const MATCH_SEAT_PARAMETER = "seat";
export const MATCH_QUERY_PARAMETER = "match";
export const MATCH_CODE_CHARACTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const MATCH_CODE_LENGTH = 6;
export const MAX_MATCH_BODY_BYTES = 256;

const MATCH_CODE = /^[2-9A-HJ-NP-Z]{6}$/i;
const MATCH_SEAT = /^[0-9a-f]{32}$/;
const MATCH_MODE = /^[a-z0-9-]{0,24}$/;
const MATCH_VERSION = /^[a-z0-9]{1,64}$/;

export const MatchRefusal = {
    Outdated: "outdated",
    Full: "full",
    Ended: "ended",
    Busy: "busy",
    TooSoon: "tooSoon",
    Failed: "failed",
} as const;

export type MatchRefusal = typeof MatchRefusal[keyof typeof MatchRefusal];

const MATCH_REFUSALS: readonly unknown[] = Object.values(MatchRefusal);

export interface MatchesOffer {
    readonly version: string;
}

export interface InviteRequest {
    readonly version: string;
    readonly name?: string;
}

export interface MatchRequest extends InviteRequest {
    readonly mode: string;
}

export interface MatchSeat {
    readonly code: string;
    readonly seat: string;
    readonly mode: string;
}

export interface MatchRefusalAnswer {
    readonly error: string;
    readonly reason: MatchRefusal;
}

export function matchesPath(game: string): string {
    return onlinePath(game, MATCHES_FOLDER);
}

export function matchPath(game: string, code: string): string {
    return onlinePath(game, MATCHES_FOLDER, code);
}

export function matchPlayPath(game: string, code: string, seat: string): string {
    return `${onlinePath(game, MATCHES_FOLDER, code, MATCH_PLAY_FOLDER)}?${MATCH_SEAT_PARAMETER}=${seat}`;
}

export function matchCodeFrom(data: unknown): string | undefined {
    return typeof data === "string" && MATCH_CODE.test(data) ? data.toUpperCase() : undefined;
}

export function isMatchSeat(data: unknown): data is string {
    return typeof data === "string" && MATCH_SEAT.test(data);
}

export function isMatchMode(data: unknown): data is string {
    return typeof data === "string" && MATCH_MODE.test(data);
}

export function isMatchVersion(data: unknown): data is string {
    return typeof data === "string" && MATCH_VERSION.test(data);
}

export function matchesOfferFrom(data: unknown): MatchesOffer | undefined {
    const version = jsonRecordOf(data)?.version;
    return isMatchVersion(version) ? {version} : undefined;
}

export function inviteRequestFrom(data: unknown): InviteRequest | undefined {
    const request = jsonRecordOf(data), version = request?.version, typedName = request?.name;
    const name = typeof typedName === "string" ? playerNameOf(typedName) : undefined;
    return isMatchVersion(version) ? {version, ...(name === undefined ? {} : {name})} : undefined;
}

export function matchRequestFrom(data: unknown): MatchRequest | undefined {
    const invite = inviteRequestFrom(data), mode = jsonRecordOf(data)?.mode;
    return invite === undefined || !isMatchMode(mode) ? undefined : {mode, ...invite};
}

export function matchSeatFrom(data: unknown): MatchSeat | undefined {
    const answer = jsonRecordOf(data), code = matchCodeFrom(answer?.code), seat = answer?.seat, mode = answer?.mode;
    return code === undefined || !isMatchSeat(seat) || !isMatchMode(mode) ? undefined : {code, seat, mode};
}

export function matchRefusalFrom(data: unknown): MatchRefusal | undefined {
    const reason = jsonRecordOf(data)?.reason;
    return MATCH_REFUSALS.includes(reason) ? reason as MatchRefusal : undefined;
}
