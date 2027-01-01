import {formatHudLines} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {SwarmConfig, SwarmState} from "../../../generated/resources";
import {bossKindAt, bossStatsOf, isBossWave} from "../../bosses/bossWaves";

const NO_INCOMING_LINE = "";
const NO_LINES: readonly string[] = [];

export function bombEarnedLines(config: SwarmConfig, state: SwarmState, values: HudValues): readonly string[] {
    return state.lastClearEarnedBomb ? formatHudLines(config.hud.wave.bombEarnedLines, values) : NO_LINES;
}

function newEnemyLines(config: SwarmConfig, wave: number): string[] {
    return config.waves.enemies.filter(enemy => enemy.firstWave === wave && enemy.incoming !== NO_INCOMING_LINE)
        .flatMap(enemy => formatHudLines(config.hud.wave.newEnemyLines, {name: enemy.name, incoming: enemy.incoming}));
}

export function waveBodyLines(config: SwarmConfig, state: SwarmState, values: HudValues): readonly string[] {
    return [...bombEarnedLines(config, state, values), ...newEnemyLines(config, state.wave)];
}

export function bossWarningLines(config: SwarmConfig, wave: number): readonly string[] {
    if (!isBossWave(config.bosses, wave)) return NO_LINES;
    const stats = bossStatsOf(config.bosses, bossKindAt(config.bosses, wave));
    return formatHudLines(config.hud.wave.bossLines, {name: stats.name, warning: stats.warning});
}
