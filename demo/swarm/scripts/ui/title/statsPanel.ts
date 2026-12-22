import {formatHudLines, formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {MS_PER_SECOND, SECONDS_PER_MINUTE} from "@jsengine/engine/math";
import {BossKind} from "../../../generated/config";
import type {SwarmConfig} from "../../../generated/config";
import {bossStatsOf} from "../../bosses/bossWaves";
import type {LifetimeStats} from "../../progress/lifetimeStats";
import type {SwarmProgress} from "../../progress/progress";
import {isUnlocked} from "../../progress/unlocks";
import {columnLines, evenLines} from "../hud/textColumns";

export const LIFETIME_PAGE = 0;

const FIRST_PAGE_NUMBER = 1;
const LIFETIME_PAGES = 1;
const NO_DEFEATS = 0;
const MINUTES_PER_HOUR = 60;
const MINUTES_DIGITS = 2;
const ZERO_DIGIT = "0";

export function statsPageCount(config: SwarmConfig): number {
    return LIFETIME_PAGES + Math.ceil(config.medals.length / config.hud.statsPanel.medalsPerPage);
}

function bossDefeatsText(config: SwarmConfig, stats: LifetimeStats): string {
    const panel = config.hud.statsPanel;
    return Object.values(BossKind).map(kind => formatHudText(panel.bossFormat, {
        name: bossStatsOf(config.bosses, kind).name,
        count: stats.bossesDefeated.get(kind) ?? NO_DEFEATS,
    })).join(panel.bossSeparator);
}

function lifetimeLines(config: SwarmConfig, stats: LifetimeStats): string[] {
    const panel = config.hud.statsPanel, minutesPlayed = Math.floor(stats.playTimeMs / MS_PER_SECOND / SECONDS_PER_MINUTE);
    const values = {
        runs: stats.runs, kills: stats.kills, bestWave: stats.bestWave, bestCombo: stats.bestCombo, bosses: bossDefeatsText(config, stats),
        hours: Math.floor(minutesPlayed / MINUTES_PER_HOUR), minutes: String(minutesPlayed % MINUTES_PER_HOUR).padStart(MINUTES_DIGITS, ZERO_DIGIT),
    };
    return columnLines(panel.rows.map(row => ({left: row.label, right: formatHudText(row.value, values)})), panel.labelColumns);
}

function medalLines(config: SwarmConfig, earned: ReadonlySet<string>, medalPage: number): string[] {
    const panel = config.hud.statsPanel, first = medalPage * panel.medalsPerPage;
    const nameColumns = Math.max(...config.medals.map(medal => medal.name.length));
    const lines = config.medals.map(medal => formatHudText(panel.medalFormat, {
        marker: isUnlocked(medal, earned) ? panel.earnedMarker : panel.unearnedMarker,
        name: medal.name.padEnd(nameColumns),
        goal: medal.unlock.hint,
    }));
    return evenLines(lines).slice(first, first + panel.medalsPerPage);
}

export function statsPanelLines(config: SwarmConfig, progress: SwarmProgress, page: number, hints: HudValues): string[] {
    const panel = config.hud.statsPanel, medals = config.medals, earnedNames = progress.unlocks.medals;
    const values = {
        ...hints, page: page + FIRST_PAGE_NUMBER, pages: statsPageCount(config),
        earned: medals.filter(medal => isUnlocked(medal, earnedNames)).length, total: medals.length,
    };
    if (page === LIFETIME_PAGE) return [...formatHudLines(panel.statsTitleLines, values), ...lifetimeLines(config, progress.stats)];
    return [...formatHudLines(panel.medalsTitleLines, values), ...medalLines(config, earnedNames, page - LIFETIME_PAGES)];
}
