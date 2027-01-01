import {formatHudText} from "@jsengine/engine/ui";
import type {RecordsConfig} from "../../generated/resources";
import {RecordTable} from "./progress";
import type {TanksProgress} from "./progress";

const FIRST_RANK = 1;
const LINE_SEPARATOR = "\n";

export function runHighlightText(records: RecordsConfig, progress: TanksProgress): string {
    const lines: string[] = [], newRecord = progress.newRecord;
    if (newRecord !== undefined) {
        lines.push(formatHudText(newRecordFormatOf(records, newRecord.table), {rank: newRecord.rank + FIRST_RANK, difficulty: newRecord.difficulty}));
    }
    for (const difficulty of progress.unlockedThisRun) lines.push(formatHudText(records.unlockedFormat, {difficulty}));
    return lines.join(LINE_SEPARATOR);
}

function newRecordFormatOf(records: RecordsConfig, table: RecordTable): string {
    switch (table) {
        case RecordTable.Solo:
            return records.newRecordFormat;
        case RecordTable.Coop:
            return records.newCoopRecordFormat;
        case RecordTable.Survival:
            return records.newSurvivalRecordFormat;
        case RecordTable.CoopSurvival:
            return records.newCoopSurvivalRecordFormat;
    }
}
