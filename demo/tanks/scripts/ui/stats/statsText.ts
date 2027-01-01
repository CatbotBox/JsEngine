import {formatHudText} from "@jsengine/engine/ui";
import type {FreeForAllHudConfig, StatsConfig} from "../../../generated/resources";
import type {LifetimeStats} from "../../progress/lifetimeStats";
import {accuracyTextOf} from "../../versus/versusRanking";

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const NO_HOURS = 0;
const NO_WAVE = 0;
const LINE_SEPARATOR = "\n";

export function playedTextOf(config: Pick<StatsConfig, "minutesFormat" | "hoursFormat">, playedMs: number): string {
    const minutes = Math.floor(playedMs / MS_PER_MINUTE), hours = Math.floor(minutes / MINUTES_PER_HOUR);
    if (hours === NO_HOURS) return formatHudText(config.minutesFormat, {minutes});
    return formatHudText(config.hoursFormat, {hours, minutes: minutes - hours * MINUTES_PER_HOUR});
}

export function statsLabelsText(config: StatsConfig): string {
    const labels = config.labels;
    return [
        labels.tanksDestroyed, labels.tanksLost, labels.shotsFired, labels.shotsHit, labels.accuracy, labels.cratesBroken, labels.powerUpsCollected, labels.stagesCleared, labels.bestSurvivalWave, labels.timePlayed,
    ].join(LINE_SEPARATOR);
}

export function statsValuesText(config: StatsConfig, accuracy: Pick<FreeForAllHudConfig, "accuracyFormat" | "noShotsText">, stats: Readonly<LifetimeStats>): string {
    return [
        stats.tanksDestroyed, stats.tanksLost, stats.shotsFired, stats.shotsHit, accuracyTextOf(accuracy, stats.shotsFired, stats.shotsHit), stats.cratesBroken, stats.powerUpsCollected, stats.stagesCleared,
        stats.bestSurvivalWave === NO_WAVE ? config.noWaveText : stats.bestSurvivalWave, playedTextOf(config, stats.playedMs),
    ].join(LINE_SEPARATOR);
}
