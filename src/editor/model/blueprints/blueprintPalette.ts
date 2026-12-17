import type {BlueprintDocument, BlueprintLink} from "../../../engine/blueprints/blueprintDocument";
import {rankedSearchIndices, searchNeedle} from "../../../engine/ui/text/searchRanking";
import type {SceneJsonValue} from "../../../engine/scene/sceneDocument";
import type {BlueprintPaletteEntry, BlueprintReport, BlueprintReportPin} from "../../project/blueprintReportApi";
import type {BlueprintConnection} from "./blueprintLinkEdits";
import {checkConnection, linkAccepts} from "./blueprintPinRules";
import type {BlueprintPinTarget} from "./blueprintPinRules";

export type PaletteEntryPins = (entry: BlueprintPaletteEntry) => readonly BlueprintReportPin[] | undefined;

export interface BlueprintPaletteFilter {
    readonly target: BlueprintPinTarget;
    readonly pinsOf: PaletteEntryPins;
}

const SEARCH_TEXT_SEPARATOR = " ";

export function paletteSearchText(entry: BlueprintPaletteEntry): string {
    return [entry.title, entry.category, entry.type].join(SEARCH_TEXT_SEPARATOR);
}

function sameJson(a: SceneJsonValue | undefined, b: SceneJsonValue): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

export function knownPaletteEntryPins(document: BlueprintDocument, reportOrUndefined: BlueprintReport | undefined): PaletteEntryPins {
    const reported = new Map((reportOrUndefined?.nodes ?? []).map(node => [node.id, node.pins]));
    const known = document.nodes.flatMap(node => {
        const pins = reported.get(node.id);
        return pins === undefined || pins.length === 0 ? [] : [{node, pins}];
    });
    return entry => known.find(({node}) => node.type === entry.type && Object.entries(entry.values).every(([key, value]) => sameJson(node.values[key], value)))?.pins;
}

export function pinFits(pin: BlueprintReportPin, target: BlueprintPinTarget): boolean {
    if (pin.direction === target.pin.direction) return false;
    return pin.direction === "out" ? linkAccepts(pin.type, target.pin.type) : linkAccepts(target.pin.type, pin.type);
}

export function paletteChoices(palette: readonly BlueprintPaletteEntry[], query: string, filterOrUndefined: BlueprintPaletteFilter | undefined): readonly BlueprintPaletteEntry[] {
    const fitting = filterOrUndefined === undefined ? palette : palette.filter(entry => {
        const pins = filterOrUndefined.pinsOf(entry);
        return pins === undefined || pins.some(pin => pinFits(pin, filterOrUndefined.target));
    });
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
