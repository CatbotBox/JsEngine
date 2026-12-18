import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {BlueprintPaletteEntry, BlueprintReportPin} from "../../project/blueprintReportApi";
import {SET_SETTING_LABEL} from "./blueprintGraphActions";
import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import {linksOf, nodeIdOf, nodesOf, nodeValuesOf, pinEndOf, withLinks, withNodes} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {withNodeValue} from "./blueprintNodeEdits";

export interface BlueprintSettingChoice {
    readonly value: string;
    readonly title: string;
    readonly pins: readonly BlueprintReportPin[];
}

export interface BlueprintSettingChange {
    readonly nodeId: string;
    readonly setting: string;
    readonly choice: BlueprintSettingChoice;
    readonly pinsBefore: readonly BlueprintReportPin[];
}

function samePin(a: BlueprintReportPin, b: BlueprintReportPin): boolean {
    return a.name === b.name && a.direction === b.direction && a.type === b.type;
}

export function nodeSettingKeysOf(palette: readonly BlueprintPaletteEntry[], type: string, values: SceneJsonObject): readonly string[] {
    const offered = palette.filter(entry => entry.type === type).flatMap(entry => Object.keys(entry.values));
    return [...new Set([...Object.keys(values), ...offered])];
}

export function settingChoicesOf(palette: readonly BlueprintPaletteEntry[], type: string, setting: string): readonly BlueprintSettingChoice[] {
    const seen = new Set<string>();
    return palette.flatMap(entry => {
        const value = entry.values[setting];
        if (entry.type !== type || typeof value !== "string" || seen.has(value)) return [];
        seen.add(value);
        return [{value, title: entry.title, pins: entry.pins}];
    });
}

function withoutStalePins(state: BlueprintState, nodeId: string, setting: string, stale: readonly BlueprintReportPin[]): BlueprintState {
    const holds = (reference: string, direction: string): boolean => {
        const end = pinEndOf(reference);
        return end.nodeId === nodeId && stale.some(pin => pin.name === end.pin && pin.direction === direction);
    };
    const unlinked = withLinks(state, linksOf(state).filter(([from, to]) => !holds(from, "out") && !holds(to, "in")));
    const cleared = new Set(stale.filter(pin => pin.direction === "in" && pin.name !== setting).map(pin => pin.name));
    return withNodes(unlinked, nodesOf(unlinked).map(node => {
        if (nodeIdOf(node) !== nodeId) return node;
        return {...node, values: Object.fromEntries(Object.entries(nodeValuesOf(node)).filter(([key]) => !cleared.has(key)))};
    }));
}

export function withSettingChosen(state: BlueprintState, change: BlueprintSettingChange): BlueprintState {
    const chosen = withNodeValue(state, change.nodeId, change.setting, change.choice.value);
    const stale = change.pinsBefore.filter(pin => !change.choice.pins.some(after => samePin(pin, after)));
    return stale.length === 0 ? chosen : withoutStalePins(chosen, change.nodeId, change.setting, stale);
}

export function chooseNodeSetting(editor: BlueprintGraphEditing, nodeId: string, setting: string, choice: BlueprintSettingChoice): boolean {
    const pinsBefore = editor.layout?.byId.get(nodeId)?.pins.map(placed => placed.pin) ?? [];
    return editor.apply(SET_SETTING_LABEL, state => withSettingChosen(state, {nodeId, setting, choice, pinsBefore}));
}
