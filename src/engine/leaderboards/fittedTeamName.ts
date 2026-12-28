import {lineWidthUnits} from "../ui/text/textColumns";
import {visibleTextUnits} from "../ui/text/textMetrics";
import type {UiTextMetrics} from "../ui/text/textMetrics";
import {SHOWN_TEAM_SEPARATOR, TEAM_NAME_SEPARATOR} from "./teamName";

const ELLIPSIS = "\u2026";
const NO_LETTERS = "";
const NO_UNITS = 0;

function ascending(first: number, second: number): number {
    return first - second;
}

function widestNameUnits(nameUnits: readonly number[], totalUnits: number): number {
    let leftUnits = totalUnits, leftNames = nameUnits.length;
    for (const units of [...nameUnits].sort(ascending)) {
        const shareUnits = Math.max(NO_UNITS, leftUnits / leftNames);
        if (units > shareUnits) return shareUnits;
        leftUnits -= units;
        leftNames--;
    }
    return Number.POSITIVE_INFINITY;
}

function shortenedName(name: string, widestUnits: number, metrics: UiTextMetrics): string {
    if (lineWidthUnits(name, metrics) <= widestUnits) return name;
    const letters = [...name];
    while (letters.length > 0 && lineWidthUnits(letters.join(NO_LETTERS) + ELLIPSIS, metrics) > widestUnits) letters.pop();
    return letters.join(NO_LETTERS).trimEnd() + ELLIPSIS;
}

export function fittedTeamName(teamName: string, widthUnits: number, metrics: UiTextMetrics): string {
    const names = teamName.split(TEAM_NAME_SEPARATOR).map(name => name.trim()), separatorUnits = lineWidthUnits(SHOWN_TEAM_SEPARATOR, metrics) * (names.length - 1);
    const widestUnits = widestNameUnits(names.map(name => lineWidthUnits(name, metrics)), visibleTextUnits(widthUnits, metrics) - separatorUnits);
    return names.map(name => shortenedName(name, widestUnits, metrics)).join(SHOWN_TEAM_SEPARATOR);
}
