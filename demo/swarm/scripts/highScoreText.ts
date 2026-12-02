import {formatHudLines, formatHudText} from "@jsengine/engine/ui";
import type {HighScoresConfig} from "../generated/config";
import {highScoreTable, HighScoreMode} from "./highScores";
import type {HighScoreBook, HighScoreEntry} from "./highScores";

export const NO_NEW_ENTRY = -1;

const FIRST_RANK = 1;
const NO_MARKER = "";

interface ColumnWidths {
    readonly rank: number;
    readonly score: number;
    readonly wave: number;
    readonly ship: number;
    readonly bestCombo: number;
}

function widestOf(rows: readonly HighScoreEntry[], width: (entry: HighScoreEntry) => number): number {
    let widest = 0;
    for (const entry of rows) widest = Math.max(widest, width(entry));
    return widest;
}

function columnWidthsOf(rows: readonly HighScoreEntry[]): ColumnWidths {
    return {
        rank: String(rows.length).length,
        score: widestOf(rows, entry => String(entry.score).length),
        wave: widestOf(rows, entry => String(entry.wave).length),
        ship: widestOf(rows, entry => entry.ship.length),
        bestCombo: widestOf(rows, entry => String(entry.bestCombo).length),
    };
}

function rowLines(format: string, rows: readonly HighScoreEntry[], newEntry: number, marker: string): string[] {
    const widths = columnWidthsOf(rows);
    const lines = rows.map((entry, index) => formatHudText(format, {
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

function shownRows(config: HighScoresConfig, book: HighScoreBook, mode: HighScoreMode, difficulty: string): readonly HighScoreEntry[] {
    return highScoreTable(book, mode, difficulty).slice(0, config.tableSize);
}

export function titleScoreLines(config: HighScoresConfig, book: HighScoreBook, mode: HighScoreMode, difficulty: string): string[] {
    const rows = shownRows(config, book, mode, difficulty), values = {mode: modeName(config, mode), difficulty};
    const table = rows.length === 0 ? formatHudLines(config.emptyLines, values) : rowLines(config.titleRowFormat, rows, NO_NEW_ENTRY, NO_MARKER);
    return [...formatHudLines(config.titleLines, values), ...table, ...formatHudLines(config.titleHintLines, values)];
}

export function gameOverScoreLines(config: HighScoresConfig, book: HighScoreBook, mode: HighScoreMode, difficulty: string, newEntry: number): string[] {
    const rows = shownRows(config, book, mode, difficulty), values = {mode: modeName(config, mode), difficulty};
    const table = rows.length === 0 ? formatHudLines(config.emptyLines, values) : rowLines(config.gameOverRowFormat, rows, newEntry, config.newEntryMarker);
    return [...formatHudLines(config.gameOverLines, values), ...table];
}
