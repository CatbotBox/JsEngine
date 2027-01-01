import {formatHudLines, formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {MS_PER_SECOND, SECONDS_PER_MINUTE} from "@jsengine/engine/math";
import {BossKind} from "../../../generated/resources";
import type {SwarmConfig} from "../../../generated/resources";
import {bossStatsOf} from "../../bosses/bossWaves";
import type {LifetimeStats} from "../../progress/lifetimeStats";
import type {SwarmProgress} from "../../progress/progress";
import {isUnlocked} from "../../progress/unlocks";
import type {TableColumn} from "../hud/hudTable";
import type {TitleInfo} from "./titleInfo";

export const LIFETIME_PAGE = 0;

const FIRST_PAGE_NUMBER = 1;
const LIFETIME_PAGES = 1;
const NO_DEFEATS = 0;
const MINUTES_PER_HOUR = 60;
const MINUTES_DIGITS = 2;
const ZERO_DIGIT = "0";
const VALUE_GAP = "  ";
const NO_LINES: readonly string[] = [];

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

function lifetimeColumns(config: SwarmConfig, stats: LifetimeStats): TableColumn[] {
    const {statsPanel: panel, colors} = config.hud, minutesPlayed = Math.floor(stats.playTimeMs / MS_PER_SECOND / SECONDS_PER_MINUTE);
    const values = {
        runs: stats.runs, kills: stats.kills, bestWave: stats.bestWave, bestCombo: stats.bestCombo, bosses: bossDefeatsText(config, stats),
        hours: Math.floor(minutesPlayed / MINUTES_PER_HOUR), minutes: String(minutesPlayed % MINUTES_PER_HOUR).padStart(MINUTES_DIGITS, ZERO_DIGIT),
    };
    return [
        {lines: panel.rows.map(row => row.label), color: colors.dim},
        {lines: panel.rows.map(row => VALUE_GAP + formatHudText(row.value, values)), color: colors.text},
    ];
}

function medalColumns(config: SwarmConfig, earned: ReadonlySet<string>, medalPage: number): TableColumn[] {
    const {statsPanel: panel, colors} = config.hud, first = medalPage * panel.medalsPerPage;
    const rows = config.medals.slice(first, first + panel.medalsPerPage).map(medal => ({
        marker: isUnlocked(medal, earned) ? panel.earnedMarker : panel.unearnedMarker, name: medal.name, goal: medal.unlock.hint,
    }));
    return panel.medalColumns.map((format, column) => ({lines: rows.map(row => formatHudText(format, row)), color: [colors.gold, colors.text, colors.dim][column] ?? colors.dim}));
}

export function statsPanelInfo(config: SwarmConfig, progress: SwarmProgress, page: number, hints: HudValues): TitleInfo {
    const panel = config.hud.statsPanel, medals = config.medals, earnedNames = progress.unlocks.medals, onLifetimePage = page === LIFETIME_PAGE;
    const values = {
        page: page + FIRST_PAGE_NUMBER, pages: statsPageCount(config),
        earned: medals.filter(medal => isUnlocked(medal, earnedNames)).length, total: medals.length,
    };
    return {
        heading: formatHudLines(onLifetimePage ? panel.statsTitleLines : panel.medalsTitleLines, values),
        body: NO_LINES,
        columns: onLifetimePage ? lifetimeColumns(config, progress.stats) : medalColumns(config, earnedNames, page - LIFETIME_PAGES),
        note: formatHudLines(panel.noteLines, hints),
    };
}
