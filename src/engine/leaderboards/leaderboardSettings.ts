import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {Int} from "../scene/fieldTypeAliases";

export enum LeaderboardBest {
    Lowest = "lowest",
    Highest = "highest",
}

export enum LeaderboardPlayers {
    One = "one",
    Team = "team",
}

export class LeaderboardDetail {
    public id = "";
    public max: Int = 0;
}

export class LeaderboardGroup {
    public id = "";
    public players: LeaderboardPlayers = LeaderboardPlayers.One;
    public best: LeaderboardBest = LeaderboardBest.Highest;
    public min: Int = 0;
    public max: Int = 0;
    public details: LeaderboardDetail[] = [];
    public boards: string[] = [];
}

export interface LeaderboardKey {
    readonly group: string;
    readonly board: string;
}

export class LeaderboardSettings extends Resource {
    public groups: LeaderboardGroup[] = [];
    public online = "ONLINE";
    public thisDevice = "THIS DEVICE";
    public loading = "Loading...";
    public noScores = "No scores yet. Be the first.";
    public unreachable = "Online scores can't be reached right now.";
    public notSent = "Not sent yet";
    public place = "Online: {place} of {count}";
    public bestPlace = "Online: your best is {place} of {count}";
    public outsideList = "Online: outside the best {count}";
    public needsName = "Enter a name to share this score";
    public teamPlace = "Online: your best team is {place} of {count}";
    public teamNeedsName = "Enter a name to be on the team list";
    public playerName = "Name: {name}";
    public noPlayerName = "Enter a name";
    public nameHeading = "YOUR NAME";
    public nameNote = "Shown to everyone who plays here";
}

const BOARD_ID = /^[A-Za-z0-9_-]{1,40}$/;

export function isBoardId(text: string): boolean {
    return BOARD_ID.test(text);
}

export function isBetterScore(best: LeaderboardBest, score: number, than: number): boolean {
    return best === LeaderboardBest.Lowest ? score < than : score > than;
}

export function declaredGroupOf(groups: readonly LeaderboardGroup[], {group: groupId, board}: LeaderboardKey): LeaderboardGroup | undefined {
    const group = groups.find(each => each.id === groupId);
    return group?.boards.includes(board) === true ? group : undefined;
}

export function leaderboardSettingsOf(world: World): LeaderboardSettings {
    return world.resources.getOrCreate(LeaderboardSettings);
}
