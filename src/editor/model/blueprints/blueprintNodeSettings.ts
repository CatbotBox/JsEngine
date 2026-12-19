import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene/sceneDocument";
import type {BlueprintPaletteEntry, BlueprintReportPin} from "../../project/blueprintReportApi";
import {NO_REFERENCE_LABEL} from "../referenceChoices";
import {CUSTOM_EVENT_TYPE, EVENT_SETTING, PARAMETERS_SETTING} from "./blueprintCustomEventEdits";
import {SET_SETTING_LABEL} from "./blueprintGraphActions";
import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import {linksOf, nodeIdOf, nodesOf, nodeValuesOf, pinEndOf, withLinks, withNodes} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {withNodeValue} from "./blueprintNodeEdits";
import {flagSettingsOf, listSettingsOf} from "./blueprintNodeListSettings";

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

export const NO_SETTING_LABEL = NO_REFERENCE_LABEL;

const NO_CHOICES: Readonly<Record<string, readonly string[]>> = {};
const EDITED_SETTINGS: Readonly<Record<string, readonly string[]>> = {[CUSTOM_EVENT_TYPE]: [EVENT_SETTING, PARAMETERS_SETTING]};
const NO_SETTINGS: readonly string[] = [];
const NO_SETTING = "";
const SETTING_GAP_CHARACTERS = 1;

function samePin(a: BlueprintReportPin, b: BlueprintReportPin): boolean {
    return a.name === b.name && a.direction === b.direction && a.type === b.type;
}

export function nodeSettingKeysOf(palette: readonly BlueprintPaletteEntry[], type: string, values: SceneJsonObject): readonly string[] {
    const offered = palette.filter(entry => entry.type === type).flatMap(entry => [...Object.keys(entry.values), ...Object.keys(entry.choices ?? NO_CHOICES)]);
    return [...new Set([...Object.keys(values), ...offered])];
}

function offeredValuesOf(entry: BlueprintPaletteEntry, setting: string): readonly string[] {
    const value = entry.values[setting];
    return typeof value === "string" ? [value] : entry.choices?.[setting] ?? [];
}

export function settingChoicesOf(palette: readonly BlueprintPaletteEntry[], type: string, setting: string): readonly BlueprintSettingChoice[] {
    const seen = new Set<string>();
    return palette.filter(entry => entry.type === type).flatMap(entry => offeredValuesOf(entry, setting).flatMap(value => {
        if (seen.has(value)) return [];
        seen.add(value);
        return [{value, title: entry.title, pins: entry.pins}];
    }));
}

export function editedSettingsOf(type: string): readonly string[] {
    return EDITED_SETTINGS[type] ?? NO_SETTINGS;
}

export function filterSettingsOf(type: string): readonly string[] {
    return [...listSettingsOf(type), ...flagSettingsOf(type)];
}

export function pickableSettingsOf(palette: readonly BlueprintPaletteEntry[], type: string, values: SceneJsonObject, pins: readonly BlueprintReportPin[]): readonly string[] {
    const excluded = new Set([...editedSettingsOf(type), ...filterSettingsOf(type), ...pins.map(pin => pin.name)]);
    return nodeSettingKeysOf(palette, type, values).filter(key => !excluded.has(key) && settingChoicesOf(palette, type, key).length > 0);
}

export function settingTextOf(storedOrNone: SceneJsonValue | undefined): string {
    return typeof storedOrNone === "string" && storedOrNone !== NO_SETTING ? storedOrNone : NO_SETTING_LABEL;
}

export function settingCharactersOf(setting: string, storedOrNone: SceneJsonValue | undefined): number {
    return setting.length + SETTING_GAP_CHARACTERS + settingTextOf(storedOrNone).length;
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
