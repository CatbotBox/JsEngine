import type {World} from "../core/world";
import {declaredBoardOf} from "./declaredBoard";
import {LeaderboardListState, leaderboardsOf} from "./leaderboards";
import {leaderboardSettingsOf} from "./leaderboardSettings";
import type {LeaderboardGroup, LeaderboardKey, LeaderboardSettings} from "./leaderboardSettings";
import {SHOWN_LEADERBOARD_ROWS} from "./onlineProtocol";
import type {LeaderboardPage, LeaderboardRow} from "./onlineProtocol";
import {isRowOf} from "./teamName";

export const MOST_SHOWN_ROWS = SHOWN_LEADERBOARD_ROWS + 1;

const NO_TEXT = "";
const NO_ROWS: readonly ShownLeaderboardRow[] = [];

export interface ShownLeaderboardRow extends LeaderboardRow {
    readonly isOwn: boolean;
    readonly followsGap: boolean;
}

export interface ShownLeaderboard {
    readonly rows: readonly ShownLeaderboardRow[];
    readonly statusText: string;
    readonly unsentScoreOrNone: number | undefined;
}

function shownRowsOf({rows, own}: LeaderboardPage, group: LeaderboardGroup, playerName: string): readonly ShownLeaderboardRow[] {
    const best = rows.map(row => ({...row, isOwn: isRowOf(group, row.name, playerName), followsGap: false}));
    if (own === undefined || best.some(({isOwn}) => isOwn)) return best;
    return [...best, {...own, isOwn: true, followsGap: own.place > best.length + 1}];
}

function statusTextOf(settings: LeaderboardSettings, state: LeaderboardListState, page: LeaderboardPage | undefined): string {
    if (state === LeaderboardListState.Unreachable) return settings.unreachable;
    if (page === undefined) return settings.loading;
    return page.rows.length > 0 ? NO_TEXT : settings.noScores;
}

export function shownLeaderboardOf(world: World, key: LeaderboardKey): ShownLeaderboard {
    const leaderboards = leaderboardsOf(world), {state, page} = leaderboards.listOf(key), settings = leaderboardSettingsOf(world);
    return {
        rows: page === undefined ? NO_ROWS : shownRowsOf(page, declaredBoardOf(settings, key).group, leaderboards.playerName),
        statusText: statusTextOf(settings, state, page),
        unsentScoreOrNone: leaderboards.unsentScoreOf(key)?.score,
    };
}
