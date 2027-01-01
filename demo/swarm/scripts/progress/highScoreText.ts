import {formatHudLines, formatHudText} from "@jsengine/engine/ui";
import type {HighScoresConfig} from "../../generated/resources";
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

export interface HighScoreText {
    readonly heading: readonly string[];
    readonly columns: readonly (readonly string[])[];
}

function rowColumns(config: HighScoresConfig, formats: readonly string[], rows: readonly RankedEntry[], newEntry: number): (readonly string[])[] {
    if (rows.length === 0) return [config.emptyLines];
    return formats.map(format => rows.map(({entry, index}) => formatHudText(format, {
        rank: index + FIRST_RANK, score: entry.score, wave: entry.wave, ship: entry.ship, bestCombo: entry.bestCombo, date: entry.date,
        marker: index === newEntry ? config.newEntryMarker : NO_MARKER,
    })));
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

export function titleScoreText(config: HighScoresConfig, book: HighScoreBook, mode: HighScoreMode, difficulty: string, rowLimit: number): HighScoreText {
    const rows = shownRows(highScoreTable(book, mode, difficulty), rowLimit, NO_NEW_ENTRY);
    return {heading: formatHudLines(config.titleLines, {mode: modeName(config, mode), difficulty}), columns: rowColumns(config, config.titleColumns, rows, NO_NEW_ENTRY)};
}

export function gameOverScoreText(config: HighScoresConfig, formats: readonly string[], book: HighScoreBook, mode: HighScoreMode, difficulty: string, newEntry: number, rowLimit: number): HighScoreText {
    const rows = shownRows(highScoreTable(book, mode, difficulty), rowLimit, newEntry);
    return {heading: formatHudLines(config.gameOverLines, {mode: modeName(config, mode), difficulty}), columns: rowColumns(config, formats, rows, newEntry)};
}
