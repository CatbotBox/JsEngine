import type {TextColor} from "@jsengine/engine/rendering";
import {formatHudText} from "@jsengine/engine/ui";
import {MarbleMedal} from "../generated/resources";
import type {MarbleConfig} from "../generated/resources";
import {gemTotalOf} from "./gems";
import {secondsText} from "./levels";
import {LevelColumn} from "./menuComponents";
import type {LevelCell} from "./menuComponents";
import {gemCountTotal, isLevelUnlocked, levelRecordAt, mostGemsTotal} from "./progress";
import type {LevelRecord, MarbleProgressData} from "./saveDocument";

const NO_TEXT = "";

type CellPlace = Readonly<Pick<LevelCell, "levelIndex" | "column">>;

function recordTextOf(config: MarbleConfig, record: LevelRecord, cell: CellPlace): string {
    const texts = config.title;
    switch (cell.column) {
        case LevelColumn.BestTime:
            return formatHudText(texts.timeText, {time: secondsText(record.bestTimeMs)});
        case LevelColumn.FewestFalls:
            return formatHudText(texts.fallsText, {falls: record.fewestFalls});
        case LevelColumn.Gems:
            return formatHudText(texts.gemsText, {gems: record.mostGems, total: gemTotalOf(config, cell.levelIndex)});
        case LevelColumn.BestMedal:
            return config.medalNames[record.bestMedal];
    }
}

export function cellTextOf(config: MarbleConfig, progress: MarbleProgressData, cell: CellPlace): string {
    const texts = config.title;
    if (config.levels[cell.levelIndex] === undefined) return NO_TEXT;
    if (!isLevelUnlocked(config, progress, cell.levelIndex)) return cell.column === LevelColumn.BestTime ? texts.lockedText : NO_TEXT;
    const record = levelRecordAt(config, progress, cell.levelIndex);
    return record === undefined ? texts.noRecordText : recordTextOf(config, record, cell);
}

export function cellColorOf(config: MarbleConfig, progress: MarbleProgressData, cell: CellPlace): TextColor {
    if (!isLevelUnlocked(config, progress, cell.levelIndex)) return config.title.lockedColor;
    const record = levelRecordAt(config, progress, cell.levelIndex);
    if (cell.column === LevelColumn.Gems) {
        const allGems = record !== undefined && record.mostGems >= gemTotalOf(config, cell.levelIndex);
        return allGems ? config.title.allGemsColor : config.title.recordColor;
    }
    if (cell.column !== LevelColumn.BestMedal) return config.title.recordColor;
    return config.medalColors[record?.bestMedal ?? MarbleMedal.None];
}

export function gemTotalTextOf(config: MarbleConfig, progress: MarbleProgressData): string {
    return formatHudText(config.title.gemTotalText, {gems: mostGemsTotal(config, progress), total: gemCountTotal(config)});
}
