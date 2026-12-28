import type {World} from "../core/world";
import {formatHudText} from "../ui/text/hudText";
import {LeaderboardListState, leaderboardsOf, ScoreSendState} from "./leaderboards";
import type {LeaderboardList} from "./leaderboards";
import {declaredGroupOf, LeaderboardPlayers, leaderboardSettingsOf} from "./leaderboardSettings";
import type {LeaderboardKey, LeaderboardSettings} from "./leaderboardSettings";
import type {LeaderboardPage} from "./onlineProtocol";

const TEN = 10;
const HUNDRED = 100;
const TEENS_TENS_DIGIT = 1;
const ORDINAL_SUFFIXES: readonly string[] = ["th", "st", "nd", "rd"];
const [DEFAULT_ORDINAL_SUFFIX] = ORDINAL_SUFFIXES;
const NO_LINE = "";
const NO_NAME = "";

export interface ScoreResult {
    readonly lineText: string;
    readonly needsName: boolean;
}

export interface BoardResult extends ScoreResult {
    readonly nameButtonText: string;
}

const NO_BOARD_RESULT: BoardResult = {lineText: NO_LINE, needsName: false, nameButtonText: NO_NAME};

export function ordinalText(place: number): string {
    const isTeen = Math.floor(place % HUNDRED / TEN) === TEENS_TENS_DIGIT;
    return place + (isTeen ? DEFAULT_ORDINAL_SUFFIX : ORDINAL_SUFFIXES[place % TEN] ?? DEFAULT_ORDINAL_SUFFIX);
}

function sentLineText(settings: LeaderboardSettings, score: number, {own, count}: LeaderboardPage): string {
    if (own === undefined) return formatHudText(settings.outsideList, {count});
    return formatHudText(own.score === score ? settings.place : settings.bestPlace, {place: ordinalText(own.place), count});
}

export function playerNameText(world: World): string {
    const name = leaderboardsOf(world).playerName, settings = leaderboardSettingsOf(world);
    return name === NO_NAME ? settings.noPlayerName : formatHudText(settings.playerName, {name});
}

export function scoreLineText(world: World, key: LeaderboardKey): string {
    const leaderboards = leaderboardsOf(world), settings = leaderboardSettingsOf(world), sent = leaderboards.sentScoreOf(key);
    if (!leaderboards.offered || sent === undefined) return NO_LINE;
    switch (sent.state) {
        case ScoreSendState.NeedsName:
            return settings.needsName;
        case ScoreSendState.Sending:
            return settings.loading;
        case ScoreSendState.Sent: {
            const {page} = leaderboards.listOf(key);
            return page === undefined ? NO_LINE : sentLineText(settings, sent.score, page);
        }
        case ScoreSendState.NotSent:
            return `${settings.unreachable} ${settings.notSent}`;
        case ScoreSendState.Refused:
            return NO_LINE;
    }
}

export function scoreResultOf(world: World, key: LeaderboardKey): ScoreResult {
    const leaderboards = leaderboardsOf(world), needsName = leaderboards.offered && leaderboards.sentScoreOf(key)?.state === ScoreSendState.NeedsName;
    return {lineText: needsName ? NO_LINE : scoreLineText(world, key), needsName};
}

function teamLineText(settings: LeaderboardSettings, {state, page}: LeaderboardList): string {
    switch (state) {
        case LeaderboardListState.Loading:
            return settings.loading;
        case LeaderboardListState.Unreachable:
            return settings.unreachable;
        case LeaderboardListState.Ready:
            return page?.own === undefined ? NO_LINE : formatHudText(settings.teamPlace, {place: ordinalText(page.own.place), count: page.count});
    }
}

export function teamResultOf(world: World, key: LeaderboardKey): ScoreResult {
    const leaderboards = leaderboardsOf(world), needsName = leaderboards.offered && leaderboards.playerName === NO_NAME;
    const hasLine = leaderboards.offered && !needsName;
    return {lineText: hasLine ? teamLineText(leaderboardSettingsOf(world), leaderboards.listOf(key)) : NO_LINE, needsName};
}

export function boardResultOf(world: World, keyOrNone: LeaderboardKey | undefined): BoardResult {
    if (keyOrNone === undefined) return NO_BOARD_RESULT;
    const settings = leaderboardSettingsOf(world), isForTeams = declaredGroupOf(settings.groups, keyOrNone)?.players === LeaderboardPlayers.Team;
    return isForTeams ? {...teamResultOf(world, keyOrNone), nameButtonText: settings.teamNeedsName} : {...scoreResultOf(world, keyOrNone), nameButtonText: settings.needsName};
}
