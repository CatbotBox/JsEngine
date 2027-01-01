import {formatHudText} from "@jsengine/engine/ui";
import type {RecordColumns, RecordsConfig} from "../../../generated/resources";
import type {HighScoreEntry} from "../../progress/highScores";
import type {SoloRecordTable} from "../../progress/onlineScores";
import {isSurvivalTable, RecordTable} from "../../progress/progress";
import {TanksRecordsField} from "./recordsComponents";

const FIRST_RANK = 1;
const LINE_SEPARATOR = "\n";
const BLANK_LINE = "";

export function difficultyFormatOf(records: RecordsConfig, table: RecordTable): string {
    switch (table) {
        case RecordTable.Solo:
            return records.difficultyFormat;
        case RecordTable.Coop:
            return records.coopDifficultyFormat;
        case RecordTable.Survival:
            return records.survivalDifficultyFormat;
        case RecordTable.CoopSurvival:
            return records.coopSurvivalDifficultyFormat;
    }
}

export function tableButtonOf(records: RecordsConfig, table: RecordTable): string {
    switch (table) {
        case RecordTable.Solo:
            return records.soloTableButton;
        case RecordTable.Coop:
            return records.coopTableButton;
        case RecordTable.Survival:
            return records.survivalTableButton;
        case RecordTable.CoopSurvival:
            return records.coopSurvivalTableButton;
    }
}

export function onlineTableButtonOf(records: RecordsConfig, table: SoloRecordTable): string {
    return table === RecordTable.Solo ? records.online.campaignTableButton : records.survivalTableButton;
}

export function recordsColumnLabel(columns: RecordColumns, field: TanksRecordsField, table: RecordTable): string {
    switch (field) {
        case TanksRecordsField.Rank:
            return columns.rank;
        case TanksRecordsField.Score:
            return columns.score;
        case TanksRecordsField.Stage:
            return isSurvivalTable(table) ? columns.wave : columns.stage;
        case TanksRecordsField.Kills:
            return columns.kills;
        case TanksRecordsField.Date:
            return columns.date;
    }
}

export function recordsValueText(records: RecordsConfig, field: TanksRecordsField, entry: HighScoreEntry, index: number, stages: number, table: RecordTable): string {
    switch (field) {
        case TanksRecordsField.Rank:
            return formatHudText(records.rankFormat, {rank: index + FIRST_RANK});
        case TanksRecordsField.Score:
            return String(entry.score);
        case TanksRecordsField.Stage:
            return isSurvivalTable(table) ? String(entry.stage) : formatHudText(records.stageFormat, {stage: entry.stage, stages});
        case TanksRecordsField.Kills:
            return String(entry.kills);
        case TanksRecordsField.Date:
            return entry.date;
    }
}

export function recordsColumnText(records: RecordsConfig, field: TanksRecordsField, entries: readonly HighScoreEntry[], stages: number, table: RecordTable): string {
    const lines = [recordsColumnLabel(records.columns, field, table)];
    for (let index = 0; index < entries.length; index++) lines.push(recordsValueText(records, field, entries[index], index, stages, table));
    for (let index = entries.length; index < records.tableSize; index++) lines.push(BLANK_LINE);
    return lines.join(LINE_SEPARATOR);
}
