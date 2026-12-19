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
const NOT_FOUND = -1;
const SAME_ORDER = 0;
const NO_PATH: readonly string[] = [];
const MEMBER_KINDS: ReadonlySet<SettingKind> = new Set<SettingKind>(["field", "raisedEvent"]);
const LIST_KINDS: ReadonlySet<SettingKind> = new Set<SettingKind>(["components"]);
const ACTION_KIND: SettingKind = "action";

type LaterChoices = Readonly<Record<string, readonly string[]>>;

interface PaletteChoice {
    readonly values: SceneJsonObject;
    readonly memberOrNone: readonly string[] | undefined;
    readonly laterOrNone: LaterChoices | undefined;
}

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
        case "component":
        case "components": {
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
        case "flag":
            return [];
    }
}

function resolvedPins(definition: BlueprintNodeDefinition, values: SceneJsonObject, scope: BlueprintScope): readonly BlueprintReportPin[] | undefined {
    const problems = new BlueprintProblems(scope.path);
    const node: BlueprintNode = {id: PALETTE_NODE_ID, type: definition.type, at: PALETTE_NODE_AT, values};
    const pins = definition.pins(new NodeSettingsResolver(node, scope, problems, scope.eventGraph));
    return problems.anyErrors ? undefined : pins;
}

function choicesOf(definition: BlueprintNodeDefinition, scope: BlueprintScope): PaletteChoice[] {
    const [setting, ...laterSettings] = definition.settings;
    const kinds = settingKindsOf(definition);
    const kind = setting === undefined ? undefined : kinds.get(setting);
    if (setting === undefined || kind === "count") return [{values: NO_VALUES, memberOrNone: undefined, laterOrNone: undefined}];
    if (kind === undefined) return [];
    const laterActions = laterSettings.filter(later => kinds.get(later) === ACTION_KIND), actions = [...scope.catalog.inputActions];
    const laterOrNone = laterActions.length === 0 ? undefined : Object.fromEntries(laterActions.map(later => [later, actions]));
    return candidatesOf(kind, scope).map((candidate): PaletteChoice => ({
        values: {[setting]: LIST_KINDS.has(kind) ? [candidate] : candidate},
        memberOrNone: MEMBER_KINDS.has(kind) ? ownerAndMember(candidate) : [candidate],
        laterOrNone,
    }));
}

function withFirstLaterChoices(values: SceneJsonObject, laterOrNone: LaterChoices | undefined): SceneJsonObject {
    if (laterOrNone === undefined) return values;
    const firsts = Object.entries(laterOrNone).flatMap(([setting, [first]]) => first === undefined ? [] : [[setting, first]]);
    return {...values, ...Object.fromEntries(firsts)};
}

function ownerAndMember(candidate: string): readonly string[] {
    const at = candidate.indexOf(FIELD_SEPARATOR);
    return at === NOT_FOUND ? [candidate] : [candidate.slice(0, at), candidate.slice(at + FIELD_SEPARATOR.length)];
}

function palettePathOf(definition: BlueprintNodeDefinition, choice: PaletteChoice): readonly string[] {
    const label = definition.labelOf?.(choice.values);
    if (label !== undefined) return [definition.category, definition.title, label.category, label.title];
    const category = blueprintNodeCategory(definition, choice.values);
    const member = choice.memberOrNone;
    return member === undefined ? [category, blueprintNodeTitle(definition, choice.values)] : [category, definition.title, ...member];
}

function entriesOf(definition: BlueprintNodeDefinition, scope: BlueprintScope): BlueprintPaletteEntry[] {
    return choicesOf(definition, scope).flatMap(choice => {
        const values = choice.values, pins = resolvedPins(definition, withFirstLaterChoices(values, choice.laterOrNone), scope);
        if (pins === undefined) return [];
        const entry = {title: blueprintNodeTitle(definition, values), category: blueprintNodeCategory(definition, values), type: definition.type, values, pins, path: palettePathOf(definition, choice)};
        return [choice.laterOrNone === undefined ? entry : {...entry, choices: choice.laterOrNone}];
    });
}

function comparePaths(a: readonly string[], b: readonly string[]): number {
    const shared = Math.min(a.length, b.length);
    for (let at = 0; at < shared; at++) {
        const order = compareText(a[at], b[at]);
        if (order !== SAME_ORDER) return order;
    }
    return a.length - b.length;
}

function byPathThenTitle(a: BlueprintPaletteEntry, b: BlueprintPaletteEntry): number {
    return comparePaths(a.path ?? NO_PATH, b.path ?? NO_PATH) || compareText(a.title, b.title);
}

export function blueprintPaletteOf(scope: BlueprintScope): BlueprintPaletteEntry[] {
    return [...BLUEPRINT_NODES.values()].flatMap(definition => entriesOf(definition, scope)).sort(byPathThenTitle);
}
