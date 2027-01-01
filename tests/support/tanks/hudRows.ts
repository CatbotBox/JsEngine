import {formatHudText} from "../../../src/engine/ui";
import type {TanksConfig} from "../../../demo/tanks/generated/resources";

const FIRST_PLAYER = 1;
const NOT_FOUND = -1;

export function showsInOrder(row: string, parts: readonly string[]): boolean {
    let from = 0;
    for (const part of parts) {
        const at = row.indexOf(part, from);
        if (at === NOT_FOUND) return false;
        from = at + part.length;
    }
    return true;
}

export function coopScoreSlots(config: TanksConfig, players: number, localPlayer: number, localKills: number): string[] {
    const hud = config.coop.hud;
    return Array.from({length: players}, (_, index) => {
        const player = index + FIRST_PLAYER;
        return player === localPlayer ? formatHudText(hud.localPlayerFormat, {player, kills: localKills}) : formatHudText(hud.playerFormat, {player});
    });
}
