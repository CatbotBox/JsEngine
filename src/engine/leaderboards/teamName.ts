import {isSamePlayer, playerKeyOf, playerNameOf} from "../online/playerName";
import {LeaderboardPlayers} from "./leaderboardSettings";
import type {LeaderboardGroup} from "./leaderboardSettings";

export const MOST_TEAM_PLAYERS = 4;
export const TEAM_NAME_SEPARATOR = ",";
export const SHOWN_TEAM_SEPARATOR = `${TEAM_NAME_SEPARATOR} `;

const FEWEST_TEAM_PLAYERS = 2;
const KEY_EDGE = "";
const FIRST_NAME = 0;

function joinedNames(texts: readonly string[]): string | undefined {
    const nameByKey = new Map<string, string>();
    for (const text of texts) {
        const name = playerNameOf(text), key = name === undefined ? undefined : playerKeyOf(name);
        if (name !== undefined && key !== undefined && !nameByKey.has(key)) nameByKey.set(key, name);
    }
    return nameByKey.size === 0 ? undefined : [...nameByKey.values()].slice(FIRST_NAME, MOST_TEAM_PLAYERS).join(SHOWN_TEAM_SEPARATOR);
}

export function teamNameOf(playerNames: readonly (string | undefined)[]): string | undefined {
    return playerNames.length < FEWEST_TEAM_PLAYERS ? undefined : joinedNames(playerNames.filter(name => name !== undefined));
}

export function teamNameFrom(text: string): string | undefined {
    const names = text.split(TEAM_NAME_SEPARATOR, MOST_TEAM_PLAYERS + 1);
    return names.length > MOST_TEAM_PLAYERS ? undefined : joinedNames(names);
}

export function teamKeyOf(teamName: string): string {
    const keys = teamName.split(TEAM_NAME_SEPARATOR).map(name => playerKeyOf(name.trim())).sort();
    return [KEY_EDGE, ...keys, KEY_EDGE].join(TEAM_NAME_SEPARATOR);
}

export function isInTeam(teamName: string, playerName: string): boolean {
    return teamKeyOf(teamName).includes(teamKeyOf(playerName));
}

export function rowNameOf({players}: LeaderboardGroup, text: string): string | undefined {
    return players === LeaderboardPlayers.Team ? teamNameFrom(text) : playerNameOf(text);
}

export function isRowOf({players}: LeaderboardGroup, rowName: string, playerName: string): boolean {
    return players === LeaderboardPlayers.Team ? isInTeam(rowName, playerName) : isSamePlayer(rowName, playerName);
}
