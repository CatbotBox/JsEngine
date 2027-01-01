import {formatHudText} from "@jsengine/engine/ui";
import {MarbleMedal, MarbleRecord} from "../generated/resources";
import type {MarbleConfig, MarbleState} from "../generated/resources";
import {gemTotalTextOf} from "./levelCells";
import {isLastLevel, secondsText} from "./levels";
import {EndingLine} from "./menuComponents";
import {bestTimesTotalMs, everyLevelCleared, gemCountTotal, levelsWithMedal, mostGemsTotal} from "./progress";
import type {MarbleProgressData} from "./saveDocument";
import {playTimeText} from "./statsPanel";

const NONE_LEFT = 0;
const ONE_LEFT = 1;
const NO_MARATHONS = 0;

export function endingOffered(config: MarbleConfig, progress: MarbleProgressData, state: MarbleState): boolean {
    return everyLevelCleared(config, progress) && (isLastLevel(config, state.levelIndex) || state.record === MarbleRecord.FirstClear);
}

function countedText(count: number, oneText: string, manyText: string): string {
    return count === ONE_LEFT ? oneText : formatHudText(manyText, {count});
}

export function leftToDoText(config: MarbleConfig, progress: MarbleProgressData): string {
    const texts = config.ending.texts;
    const goldsLeft = config.levels.length - levelsWithMedal(config, progress, MarbleMedal.Gold), gemsLeft = gemCountTotal(config) - mostGemsTotal(config, progress);
    if (goldsLeft <= NONE_LEFT && gemsLeft <= NONE_LEFT) return texts.perfectText;
    const golds = countedText(goldsLeft, texts.oneGoldText, texts.goldsText), gems = countedText(gemsLeft, texts.oneGemText, texts.gemsText);
    const bothLeft = goldsLeft > NONE_LEFT && gemsLeft > NONE_LEFT;
    const left = bothLeft ? formatHudText(texts.bothLeftText, {golds, gems}) : formatHudText(texts.oneLeftText, {left: goldsLeft > NONE_LEFT ? golds : gems});
    return progress.marathonRuns.length === NO_MARATHONS ? formatHudText(texts.marathonOpenText, {left}) : left;
}

function medalCountText(config: MarbleConfig, progress: MarbleProgressData, medal: MarbleMedal): string {
    return formatHudText(config.ending.texts.medalText, {medal: config.medalNames[medal], count: levelsWithMedal(config, progress, medal)});
}

export function endingLineText(config: MarbleConfig, progress: MarbleProgressData, line: EndingLine): string {
    const texts = config.ending.texts;
    switch (line) {
        case EndingLine.Cleared:
            return formatHudText(texts.clearedText, {count: config.levels.length});
        case EndingLine.Gold:
            return medalCountText(config, progress, MarbleMedal.Gold);
        case EndingLine.Silver:
            return medalCountText(config, progress, MarbleMedal.Silver);
        case EndingLine.Bronze:
            return medalCountText(config, progress, MarbleMedal.Bronze);
        case EndingLine.BestTotal:
            return formatHudText(config.results.bestTotalText, {time: secondsText(bestTimesTotalMs(config, progress))});
        case EndingLine.Gems:
            return gemTotalTextOf(config, progress);
        case EndingLine.Falls:
            return formatHudText(texts.fallsText, {falls: progress.stats.falls});
        case EndingLine.PlayTime:
            return formatHudText(texts.playTimeText, {time: playTimeText(config.stats.texts, progress.stats.playTimeMs)});
        case EndingLine.Left:
            return leftToDoText(config, progress);
    }
}
