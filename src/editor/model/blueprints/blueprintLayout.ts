import type {BlueprintDocument, BlueprintLink, BlueprintNode} from "../../../engine/blueprints/blueprintDocument";
import type {BlueprintPaletteEntry, BlueprintReplayNote, BlueprintReport, BlueprintReportNode, BlueprintReportPin, BlueprintReportPinDirection} from "../../project/blueprintReportApi";
import type {BlueprintPoint, BlueprintRect} from "./blueprintGeometry";
import {pinEndOf, pinReference} from "./blueprintGraphJson";
import {literalCharactersOf} from "./blueprintLiteralShown";
import type {BlueprintPinEnd} from "./blueprintGraphJson";
import {pickableSettingsOf, settingCharactersOf} from "./blueprintNodeSettings";
import {nodeWidthOf} from "./blueprintNodeWidths";
import type {BlueprintTextMeasure} from "./blueprintNodeWidths";
import {headerTextOf} from "./blueprintReplayNotes";

export interface BlueprintPinLayout {
    readonly end: BlueprintPinEnd;
    readonly pin: BlueprintReportPin;
    readonly row: number;
    readonly anchor: BlueprintPoint;
}

export interface BlueprintSettingLayout {
    readonly name: string;
    readonly row: number;
}

export interface BlueprintNodeLayout {
    readonly id: string;
    readonly type: string;
    readonly title: string;
    readonly category: string;
    readonly rect: BlueprintRect;
    readonly pins: readonly BlueprintPinLayout[];
    readonly settings: readonly BlueprintSettingLayout[];
    readonly reported: boolean;
    readonly replay: BlueprintReplayNote | undefined;
    readonly description: string | undefined;
}

export interface BlueprintWire {
    readonly link: BlueprintLink;
    readonly from: BlueprintPoint;
    readonly to: BlueprintPoint;
    readonly type: string | undefined;
}

export interface BlueprintGraphLayout {
    readonly nodes: readonly BlueprintNodeLayout[];
    readonly byId: ReadonlyMap<string, BlueprintNodeLayout>;
    readonly wires: readonly BlueprintWire[];
}

export const NODE_HEADER_HEIGHT = 24;
export const PIN_ROW_HEIGHT = 20;
export const NODE_FOOTER_HEIGHT = 8;
export const PROVISIONAL_BODY_ROWS = 1;

const ROW_MIDDLE = 0.5;
const HEADER_MIDDLE = 0.5;
const NO_CATEGORY = "";
const NO_CHARACTERS = 0;
const NO_LINKED_INPUTS: ReadonlySet<string> = new Set<string>();
const NO_PALETTE: readonly BlueprintPaletteEntry[] = [];

function pinAnchor(node: BlueprintNode, width: number, direction: BlueprintReportPinDirection, row: number): BlueprintPoint {
    const [x, y] = node.at;
    return {x: direction === "in" ? x : x + width, y: y + NODE_HEADER_HEIGHT + (row + ROW_MIDDLE) * PIN_ROW_HEIGHT};
}

export function nodeLayoutOf(node: BlueprintNode, reportedOrUndefined: BlueprintReportNode | undefined, measure: BlueprintTextMeasure, linkedInputs: ReadonlySet<string> = NO_LINKED_INPUTS, palette: readonly BlueprintPaletteEntry[] = NO_PALETTE): BlueprintNodeLayout {
    const pins = reportedOrUndefined?.pins ?? [], title = reportedOrUndefined?.title ?? node.type, replay = reportedOrUndefined?.replay;
    const literalCharacters = (input: BlueprintReportPin): number => linkedInputs.has(pinReference({nodeId: node.id, pin: input.name})) ? NO_CHARACTERS : literalCharactersOf(input, node.values[input.name]);
    const settingNames = pickableSettingsOf(palette, node.type, node.values, pins);
    const width = nodeWidthOf(headerTextOf(title, replay), pins, measure, literalCharacters, settingNames.map(name => settingCharactersOf(name, node.values[name])));
    const placed = (direction: BlueprintReportPinDirection): BlueprintPinLayout[] => pins.filter(pin => pin.direction === direction)
        .map((pin, row) => ({end: {nodeId: node.id, pin: pin.name}, pin, row, anchor: pinAnchor(node, width, direction, row)}));
    const inputs = placed("in"), outputs = placed("out");
    const pinRows = reportedOrUndefined === undefined ? PROVISIONAL_BODY_ROWS : Math.max(inputs.length, outputs.length);
    const settings = settingNames.map((name, index): BlueprintSettingLayout => ({name, row: pinRows + index})), rows = pinRows + settings.length;
    return {
        id: node.id,
        type: node.type,
        title,
        category: reportedOrUndefined?.category ?? NO_CATEGORY,
        rect: {x: node.at[0], y: node.at[1], width, height: NODE_HEADER_HEIGHT + rows * PIN_ROW_HEIGHT + NODE_FOOTER_HEIGHT},
        pins: [...inputs, ...outputs],
        settings,
        reported: reportedOrUndefined !== undefined,
        replay,
        description: reportedOrUndefined?.description,
    };
}

export function settingRowOf(layout: BlueprintNodeLayout | undefined, setting: string): number | undefined {
    return layout?.settings.find(placed => placed.name === setting)?.row;
}

export function pinLayoutOf(layout: BlueprintNodeLayout | undefined, pin: string, direction: BlueprintReportPinDirection): BlueprintPinLayout | undefined {
    return layout?.pins.find(placed => placed.end.pin === pin && placed.pin.direction === direction);
}

function endAnchor(layout: BlueprintNodeLayout, pin: string, direction: BlueprintReportPinDirection): BlueprintPoint {
    const placed = pinLayoutOf(layout, pin, direction);
    if (placed !== undefined) return placed.anchor;
    const {x, y, width} = layout.rect;
    return {x: direction === "in" ? x : x + width, y: y + NODE_HEADER_HEIGHT * HEADER_MIDDLE};
}

function wireOf(link: BlueprintLink, byId: ReadonlyMap<string, BlueprintNodeLayout>): BlueprintWire[] {
    const from = pinEndOf(link[0]), to = pinEndOf(link[1]);
    const source = byId.get(from.nodeId), target = byId.get(to.nodeId);
    if (source === undefined || target === undefined) return [];
    return [{link, from: endAnchor(source, from.pin, "out"), to: endAnchor(target, to.pin, "in"), type: pinLayoutOf(source, from.pin, "out")?.pin.type}];
}

export function blueprintLayoutOf(document: BlueprintDocument, reportOrUndefined: BlueprintReport | undefined, measure: BlueprintTextMeasure): BlueprintGraphLayout {
    const reported = new Map((reportOrUndefined?.nodes ?? []).map(node => [node.id, node])), linkedInputs = new Set(document.links.map(link => link[1]));
    const palette = reportOrUndefined?.palette ?? NO_PALETTE;
    const nodes = document.nodes.map(node => nodeLayoutOf(node, reported.get(node.id), measure, linkedInputs, palette)), byId = new Map(nodes.map(node => [node.id, node]));
    return {nodes, byId, wires: document.links.flatMap(link => wireOf(link, byId))};
}
