import {formatHudLines, formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {HighScoresConfig} from "../../generated/config";
import {highScoreTable, HighScoreMode} from "./highScores";
import type {HighScoreBook, HighScoreEntry} from "./highScores";

export const NO_NEW_ENTRY = -1;

const FIRST_RANK = 1;
const MIN_SHOWN_ROWS = 1;
const NO_MARKER = "";

interface RankedEntry {
    readonly entry: HighScoreEntry;
    readonly index: number;
}

interface ColumnWidths {
    readonly rank: number;
    readonly score: number;
    readonly wave: number;
    readonly ship: number;
    readonly bestCombo: number;
}

function widestOf(rows: readonly RankedEntry[], width: (row: RankedEntry) => number): number {
    let widest = 0;
    for (const row of rows) widest = Math.max(widest, width(row));
    return widest;
}

function columnWidthsOf(rows: readonly RankedEntry[]): ColumnWidths {
    return {
        rank: widestOf(rows, row => String(row.index + FIRST_RANK).length),
        score: widestOf(rows, row => String(row.entry.score).length),
        wave: widestOf(rows, row => String(row.entry.wave).length),
        ship: widestOf(rows, row => row.entry.ship.length),
        bestCombo: widestOf(rows, row => String(row.entry.bestCombo).length),
    };
}

function rowLines(format: string, rows: readonly RankedEntry[], newEntry: number, marker: string): string[] {
    const widths = columnWidthsOf(rows);
    const lines = rows.map(({entry, index}) => formatHudText(format, {
        rank: String(index + FIRST_RANK).padStart(widths.rank),
        score: String(entry.score).padStart(widths.score),
        wave: String(entry.wave).padEnd(widths.wave),
        ship: entry.ship.padEnd(widths.ship),
        bestCombo: String(entry.bestCombo).padEnd(widths.bestCombo),
        date: entry.date,
        marker: index === newEntry ? marker : NO_MARKER,
    }).trimEnd());
    const widest = Math.max(...lines.map(line => line.length));
    return lines.map(line => line.padEnd(widest));
}

function modeName(config: HighScoresConfig, mode: HighScoreMode): string {
    return mode === HighScoreMode.Coop ? config.coopName : config.soloName;
}

function shownRows(table: readonly HighScoreEntry[], limit: number, newEntry: number): RankedEntry[] {
    const shown = Math.max(MIN_SHOWN_ROWS, limit);
    const rows = table.slice(0, shown).map((entry, index) => ({entry, index}));
    if (newEntry >= shown && newEntry < table.length) rows[shown - 1] = {entry: table[newEntry], index: newEntry};
    return rows;
}

export function titleScoreLines(config: HighScoresConfig, book: HighScoreBook, mode: HighScoreMode, difficulty: string, rowLimit: number, hints: HudValues): string[] {
    const rows = shownRows(highScoreTable(book, mode, difficulty), rowLimit, NO_NEW_ENTRY), values = {...hints, mode: modeName(config, mode), difficulty};
    const table = rows.length === 0 ? formatHudLines(config.emptyLines, values) : rowLines(config.titleRowFormat, rows, NO_NEW_ENTRY, NO_MARKER);
    return [...formatHudLines(config.titleLines, values), ...table];
}

export function customRunScoreLines(config: HighScoresConfig, mode: HighScoreMode, difficulty: string): string[] {
    return formatHudLines(config.customRunLines, {mode: modeName(config, mode), difficulty});
}

export function gameOverScoreLines(config: HighScoresConfig, book: HighScoreBook, mode: HighScoreMode, difficulty: string, newEntry: number, rowLimit: number): string[] {
    const rows = shownRows(highScoreTable(book, mode, difficulty), rowLimit, newEntry), values = {mode: modeName(config, mode), difficulty};
    const table = rows.length === 0 ? formatHudLines(config.emptyLines, values) : rowLines(config.gameOverRowFormat, rows, newEntry, config.newEntryMarker);
    return [...formatHudLines(config.gameOverLines, values), ...table];
}
