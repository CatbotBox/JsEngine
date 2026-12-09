import {formatHudText} from "@jsengine/engine/ui";
import type {RecordsConfig} from "../../generated/config";
import {RecordTable} from "./progress";
import type {TanksProgress} from "./progress";

const FIRST_RANK = 1;
const LINE_SEPARATOR = "\n";

export function runHighlightText(records: RecordsConfig, progress: TanksProgress): string {
    const lines: string[] = [], newRecord = progress.newRecord;
    if (newRecord !== undefined) {
        const format = newRecord.table === RecordTable.Coop ? records.newCoopRecordFormat : records.newRecordFormat;
        lines.push(formatHudText(format, {rank: newRecord.rank + FIRST_RANK, difficulty: newRecord.difficulty}));
    }
    for (const difficulty of progress.unlockedThisRun) lines.push(formatHudText(records.unlockedFormat, {difficulty}));
    return lines.join(LINE_SEPARATOR);
}
