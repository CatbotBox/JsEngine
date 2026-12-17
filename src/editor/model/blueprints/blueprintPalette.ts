import type {BlueprintLink} from "../../../engine/blueprints/blueprintDocument";
import {rankedSearchIndices, searchNeedle} from "../../../engine/ui/text/searchRanking";
import type {BlueprintPaletteEntry, BlueprintReportPin} from "../../project/blueprintReportApi";
import type {BlueprintConnection} from "./blueprintLinkEdits";
import {checkConnection, linkAccepts} from "./blueprintPinRules";
import type {BlueprintPinTarget} from "./blueprintPinRules";

const SEARCH_TEXT_SEPARATOR = " ";

export function paletteSearchText(entry: BlueprintPaletteEntry): string {
    return [entry.title, entry.category, entry.type].join(SEARCH_TEXT_SEPARATOR);
}

export function pinFits(pin: BlueprintReportPin, target: BlueprintPinTarget): boolean {
    if (pin.direction === target.pin.direction) return false;
    return pin.direction === "out" ? linkAccepts(pin.type, target.pin.type) : linkAccepts(target.pin.type, pin.type);
}

export function paletteChoices(palette: readonly BlueprintPaletteEntry[], query: string, targetOrUndefined: BlueprintPinTarget | undefined): readonly BlueprintPaletteEntry[] {
    const fitting = targetOrUndefined === undefined ? palette : palette.filter(entry => entry.pins.some(pin => pinFits(pin, targetOrUndefined)));
    const ranked = rankedSearchIndices(searchNeedle(query), fitting.length, index => fitting[index].title, index => paletteSearchText(fitting[index]));
    return ranked.map(index => fitting[index]);
}

export function firstConnection(pins: readonly BlueprintReportPin[], nodeId: string, target: BlueprintPinTarget, links: readonly BlueprintLink[]): BlueprintConnection | undefined {
    for (const pin of pins) {
        if (!pinFits(pin, target)) continue;
        const check = checkConnection({end: {nodeId, pin: pin.name}, pin}, target, links);
        if (check.kind === "accepted") return check.connection;
    }
    return undefined;
}
