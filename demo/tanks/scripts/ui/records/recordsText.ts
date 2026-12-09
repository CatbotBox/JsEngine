import {formatHudText} from "@jsengine/engine/ui";
import type {RecordColumns, RecordsConfig} from "../../../generated/config";
import type {HighScoreEntry} from "../../progress/highScores";
import {TanksRecordsField} from "./recordsComponents";

const FIRST_RANK = 1;
const LINE_SEPARATOR = "\n";
const BLANK_LINE = "";

function labelOf(columns: RecordColumns, field: TanksRecordsField): string {
    switch (field) {
        case TanksRecordsField.Rank:
            return columns.rank;
        case TanksRecordsField.Score:
            return columns.score;
        case TanksRecordsField.Stage:
            return columns.stage;
        case TanksRecordsField.Kills:
            return columns.kills;
        case TanksRecordsField.Date:
            return columns.date;
    }
}

function valueOf(records: RecordsConfig, field: TanksRecordsField, entry: HighScoreEntry, index: number, stages: number): string {
    switch (field) {
        case TanksRecordsField.Rank:
            return formatHudText(records.rankFormat, {rank: index + FIRST_RANK});
        case TanksRecordsField.Score:
            return String(entry.score);
        case TanksRecordsField.Stage:
            return formatHudText(records.stageFormat, {stage: entry.stage, stages});
        case TanksRecordsField.Kills:
            return String(entry.kills);
        case TanksRecordsField.Date:
            return entry.date;
    }
}

export function recordsColumnText(records: RecordsConfig, field: TanksRecordsField, table: readonly HighScoreEntry[], stages: number): string {
    const lines = [labelOf(records.columns, field)];
    for (let index = 0; index < table.length; index++) lines.push(valueOf(records, field, table[index], index, stages));
    for (let index = table.length; index < records.tableSize; index++) lines.push(BLANK_LINE);
    return lines.join(LINE_SEPARATOR);
}
