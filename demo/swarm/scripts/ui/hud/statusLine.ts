import {COLUMN_METRICS, formatHudText, lineWidthUnits} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {Int} from "@jsengine/engine/scene";
import type {AugmentConfig, AugmentTagLayout, StatusLayout, SwarmHudConfig} from "../../../generated/resources";
import {picksOf} from "../../augments/augmentPicks";

const NO_TEXT = "";
const NOT_PICKED = 0;
const SINGLE_PICK = 1;
const NO_TAGS = 0;
const ONE_TAG = 1;

export interface StatusSegments {
    readonly combo: boolean;
    readonly magazine: boolean;
    readonly lastLife: boolean;
    readonly customRun: boolean;
}

export interface StatusRow {
    readonly status: string;
    readonly stats: string;
}

function statusLineOf(layout: StatusLayout, values: HudValues, segments: StatusSegments): string {
    let format = layout.statusFormat;
    if (segments.combo) format += layout.comboFormat;
    if (segments.magazine) format += layout.magazineFormat;
    if (segments.lastLife) format += layout.lastLifeFormat;
    return formatHudText(format, segments.customRun ? {...values, difficulty: formatHudText(layout.customRunFormat, values)} : values);
}

export function fittedStatusRow(config: SwarmHudConfig, values: HudValues, reserved: StatusSegments, shown: StatusSegments, statsFormats: readonly string[], statsValues: HudValues, columns: number): StatusRow {
    for (const layout of config.statusLayouts) {
        const reservedColumns = lineWidthUnits(statusLineOf(layout, values, reserved), COLUMN_METRICS) + config.statusStatsGapColumns;
        for (const statsFormat of statsFormats) {
            const stats = formatHudText(statsFormat, statsValues);
            if (reservedColumns + lineWidthUnits(stats, COLUMN_METRICS) <= columns) return {status: statusLineOf(layout, values, shown), stats};
        }
    }
    const tightest = config.statusLayouts[config.statusLayouts.length - 1];
    return {status: tightest === undefined ? NO_TEXT : statusLineOf(tightest, values, shown), stats: NO_TEXT};
}

function augmentTagsOf(layout: AugmentTagLayout, augments: readonly AugmentConfig[], picks: readonly Int[]): string[] {
    const tags: string[] = [];
    for (let index = 0; index < augments.length; index++) {
        const count = picksOf(picks, index);
        if (count === NOT_PICKED) continue;
        tags.push(formatHudText(count === SINGLE_PICK ? layout.singleFormat : layout.format, {name: augments[index].name, tag: augments[index].tag, count}));
    }
    return tags;
}

function overflowedTagLine(tags: readonly string[], separator: string, overflowFormat: string, columns: number): string {
    let line = NO_TEXT;
    for (let shownTags = tags.length - ONE_TAG; shownTags >= NO_TAGS; shownTags--) {
        line = [...tags.slice(NO_TAGS, shownTags), formatHudText(overflowFormat, {more: tags.length - shownTags})].join(separator);
        if (lineWidthUnits(line, COLUMN_METRICS) <= columns) return line;
    }
    return line;
}

export function fittedAugmentTagLine(config: SwarmHudConfig, augments: readonly AugmentConfig[], picks: readonly Int[], columns: number): string {
    let tags: string[] = [];
    for (const layout of config.augmentTagLayouts) {
        tags = augmentTagsOf(layout, augments, picks);
        const line = tags.join(layout.separator);
        if (lineWidthUnits(line, COLUMN_METRICS) <= columns) return line;
    }
    const tightest = config.augmentTagLayouts[config.augmentTagLayouts.length - 1];
    return tightest === undefined ? NO_TEXT : overflowedTagLine(tags, tightest.separator, config.augmentOverflowFormat, columns);
}
