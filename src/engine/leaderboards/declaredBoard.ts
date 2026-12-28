import {declaredGroupOf, LeaderboardPlayers} from "./leaderboardSettings";
import type {LeaderboardGroup, LeaderboardKey, LeaderboardSettings} from "./leaderboardSettings";
import type {ScoreDetails} from "./onlineProtocol";

export interface DeclaredBoard {
    readonly key: LeaderboardKey;
    readonly group: LeaderboardGroup;
}

export function boardTextOf({group, board}: LeaderboardKey): string {
    return `${group}/${board}`;
}

export function declaredBoardOf({groups}: LeaderboardSettings, key: LeaderboardKey): DeclaredBoard {
    const group = declaredGroupOf(groups, key);
    if (group === undefined) throw new Error(`The leaderboard "${boardTextOf(key)}" is not declared in the LeaderboardSettings`);
    return {key, group};
}

export function requirePlayerBoard({key, group}: DeclaredBoard): void {
    if (group.players !== LeaderboardPlayers.One) throw new Error(`The leaderboard "${boardTextOf(key)}" is for teams: its scores are reported by the server of a match, with reportTeamScore`);
}

export function requireTeamBoard({key, group}: DeclaredBoard): void {
    if (group.players !== LeaderboardPlayers.Team) throw new Error(`The leaderboard "${boardTextOf(key)}" is for single players: its scores are submitted by the player's page, not with reportTeamScore`);
}

export function requireDeclaredDetails({key, group}: DeclaredBoard, details: ScoreDetails): void {
    const declared = group.details.map(({id}) => id).sort(), given = Object.keys(details).sort();
    if (declared.join() !== given.join()) throw new Error(`A score of the leaderboard "${boardTextOf(key)}" has the details "${declared.join(", ")}", not "${given.join(", ")}"`);
}
