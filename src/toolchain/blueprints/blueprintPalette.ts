import type {BlueprintNode, BlueprintNodePosition} from "../../engine/blueprints/blueprintDocument";
import type {SceneJsonObject} from "../../engine/scene/sceneDocument";
import type {BlueprintPaletteEntry, BlueprintReportPin} from "../../editor/project/blueprintReportApi";
import {compareText} from "../generate/projectSources";
import type {BlueprintNodeDefinition} from "./blueprintNodeDefinition";
import {blueprintNodeCategory, blueprintNodeTitle} from "./blueprintNodeLabels";
import {BLUEPRINT_NODES} from "./blueprintNodes";
import {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintScope} from "./blueprintScope";
import {NodeSettingsResolver} from "./blueprintSetup";
import {settingKindsOf} from "./blueprintSettingKinds";
import type {SettingKind} from "./blueprintSettingKinds";

const PALETTE_NODE_ID = "palette";
const PALETTE_NODE_AT: BlueprintNodePosition = [0, 0];
const FIELD_SEPARATOR = ".";
const NO_VALUES: SceneJsonObject = {};

function visibleTypeNames(scope: BlueprintScope): string[] {
    return scope.typeNames().filter(name => name === scope.ownName || scope.catalog.types.get(name)?.blueprintPath !== scope.path);
}

function fieldNames(scope: BlueprintScope): string[] {
    return visibleTypeNames(scope).flatMap(name => {
        const type = scope.type(name);
        const fields = type === undefined ? undefined : type.kind === "own" ? type.fields : type.type.fields;
        return [...fields?.keys() ?? []].map(key => `${name}${FIELD_SEPARATOR}${key}`);
    });
}

function raisedEventNames(scope: BlueprintScope): string[] {
    const own = [...scope.customEvents.keys()].map(event => `${scope.ownName}${FIELD_SEPARATOR}${event}`);
    const others = visibleTypeNames(scope).filter(name => name !== scope.ownName).flatMap(name => {
        const events = scope.catalog.types.get(name)?.events;
        return [...events?.keys() ?? []].map(event => `${name}${FIELD_SEPARATOR}${event}`);
    });
    return [...own, ...others];
}

function candidatesOf(kind: SettingKind, scope: BlueprintScope): readonly string[] {
    switch (kind) {
        case "field":
            return fieldNames(scope);
        case "variable":
            return [...scope.variables.keys()];
        case "component": {
            const visible = new Set(visibleTypeNames(scope));
            return scope.componentNames().filter(name => visible.has(name));
        }
        case "action":
            return [...scope.catalog.inputActions];
        case "scene":
            return [...scope.catalog.scenes];
        case "function":
            return [...scope.catalog.functions.keys()];
        case "graphFunction":
            return [...scope.functions.keys()];
        case "raisedEvent":
            return raisedEventNames(scope);
        case "count":
        case "eventName":
            return [];
    }
}

function resolvedPins(definition: BlueprintNodeDefinition, values: SceneJsonObject, scope: BlueprintScope): readonly BlueprintReportPin[] | undefined {
    const problems = new BlueprintProblems(scope.path);
    const node: BlueprintNode = {id: PALETTE_NODE_ID, type: definition.type, at: PALETTE_NODE_AT, values};
    const pins = definition.pins(new NodeSettingsResolver(node, scope, problems, scope.eventGraph));
    return problems.any ? undefined : pins;
}

function valuesOf(definition: BlueprintNodeDefinition, scope: BlueprintScope): SceneJsonObject[] {
    const [setting] = definition.settings;
    const kind = setting === undefined ? undefined : settingKindsOf(definition).get(setting);
    if (setting === undefined || kind === "count") return [NO_VALUES];
    if (kind === undefined) return [];
    return candidatesOf(kind, scope).map(candidate => ({[setting]: candidate}));
}

function entriesOf(definition: BlueprintNodeDefinition, scope: BlueprintScope): BlueprintPaletteEntry[] {
    return valuesOf(definition, scope).flatMap(values => {
        const pins = resolvedPins(definition, values, scope);
        return pins === undefined ? [] : [{title: blueprintNodeTitle(definition, values), category: blueprintNodeCategory(definition, values), type: definition.type, values, pins}];
    });
}

function byCategoryThenTitle(a: BlueprintPaletteEntry, b: BlueprintPaletteEntry): number {
    return compareText(a.category, b.category) || compareText(a.title, b.title);
}

export function blueprintPaletteOf(scope: BlueprintScope): BlueprintPaletteEntry[] {
    return [...BLUEPRINT_NODES.values()].flatMap(definition => entriesOf(definition, scope)).sort(byCategoryThenTitle);
}
