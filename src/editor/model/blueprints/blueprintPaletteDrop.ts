import type {BlueprintParameter} from "../../../engine/blueprints/blueprintDocument";
import type {BlueprintPaletteEntry, BlueprintReportPin, BlueprintReportPinDirection} from "../../project/blueprintReportApi";
import {CUSTOM_EVENT_TYPE, EVENT_SETTING, freshEventName, PARAMETERS_SETTING} from "./blueprintCustomEventEdits";
import {FUNCTION_ENTRY_TYPE, FUNCTION_RETURN_TYPE, functionNamed} from "./blueprintFunctionEdits";
import {addNodes, connect} from "./blueprintGraphActions";
import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import type {BlueprintPoint} from "./blueprintGeometry";
import {linksOf, nodeIdsOf, nodesOf, nodeTypeOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {nodeWidthOf} from "./blueprintNodeWidths";
import {firstConnection} from "./blueprintPalette";
import {decodedParametersIn} from "./blueprintParameterEdits";
import {EXEC_PIN_TYPE} from "./blueprintPinRules";
import type {BlueprintPinTarget} from "./blueprintPinRules";
import {EVENT_GRAPH} from "./blueprintShownGraph";
import type {BlueprintGraphName} from "./blueprintShownGraph";

const DROP_COALESCE_PREFIX = "blueprint.paletteDrop:";

export const CUSTOM_EVENT_TITLE = "Custom Event";
export const CUSTOM_EVENT_CATEGORY = "Events";
export const FUNCTION_ENTRY_TITLE = "Function Entry";
export const FUNCTION_RETURN_TITLE = "Return";
export const FUNCTIONS_CATEGORY = "Functions";

const NO_ENTRIES: readonly BlueprintPaletteEntry[] = [];
const EXEC_THEN = "then";
const EXEC_IN = "in";
const NO_VALUES = {};
const NOT_FOUND = -1;

let nextDrop = 1;

export function customEventPaletteEntry(state: BlueprintState): BlueprintPaletteEntry {
    return {
        title: CUSTOM_EVENT_TITLE,
        category: CUSTOM_EVENT_CATEGORY,
        type: CUSTOM_EVENT_TYPE,
        values: {[EVENT_SETTING]: freshEventName(state), [PARAMETERS_SETTING]: []},
        pins: [{name: EXEC_THEN, direction: "out", type: EXEC_PIN_TYPE}],
    };
}

function parameterPins(parameters: readonly BlueprintParameter[], direction: BlueprintReportPinDirection): BlueprintReportPin[] {
    return parameters.map(parameter => ({name: parameter.name, direction, type: parameter.type}));
}

export function functionEntryPaletteEntry(state: BlueprintState, name: string): BlueprintPaletteEntry {
    const inputs = decodedParametersIn(functionNamed(state, name)?.inputs);
    return {
        title: FUNCTION_ENTRY_TITLE,
        category: FUNCTIONS_CATEGORY,
        type: FUNCTION_ENTRY_TYPE,
        values: NO_VALUES,
        pins: [{name: EXEC_THEN, direction: "out", type: EXEC_PIN_TYPE}, ...parameterPins(inputs, "out")],
    };
}

export function functionReturnPaletteEntry(state: BlueprintState, name: string): BlueprintPaletteEntry {
    const outputs = decodedParametersIn(functionNamed(state, name)?.outputs);
    return {
        title: FUNCTION_RETURN_TITLE,
        category: FUNCTIONS_CATEGORY,
        type: FUNCTION_RETURN_TYPE,
        values: NO_VALUES,
        pins: [{name: EXEC_IN, direction: "in", type: EXEC_PIN_TYPE}, ...parameterPins(outputs, "in")],
    };
}

function shownFunctionHasEntry(shownState: BlueprintState): boolean {
    return nodesOf(shownState).some(node => nodeTypeOf(node) === FUNCTION_ENTRY_TYPE);
}

function clientEntriesOf(fileState: BlueprintState, shownState: BlueprintState, graph: BlueprintGraphName): {readonly category: string, readonly entries: readonly BlueprintPaletteEntry[]} {
    if (graph === EVENT_GRAPH) return {category: CUSTOM_EVENT_CATEGORY, entries: [customEventPaletteEntry(fileState)]};
    const entry = shownFunctionHasEntry(shownState) ? [] : [functionEntryPaletteEntry(fileState, graph)];
    return {category: FUNCTIONS_CATEGORY, entries: [...entry, functionReturnPaletteEntry(fileState, graph)]};
}

export function graphPaletteOf(editor: BlueprintGraphEditing): readonly BlueprintPaletteEntry[] {
    const palette = editor.report?.palette ?? NO_ENTRIES, fileState = editor.fileState, shownState = editor.state;
    if (fileState === undefined || shownState === undefined) return palette;
    const {category, entries} = clientEntriesOf(fileState, shownState, editor.graph);
    const first = palette.findIndex(entry => entry.category === category), at = first === NOT_FOUND ? palette.length : first;
    return [...palette.slice(0, at), ...entries, ...palette.slice(at)];
}

function nodeCornerFor(editor: BlueprintGraphEditing, entry: BlueprintPaletteEntry, at: BlueprintPoint, targetOrUndefined: BlueprintPinTarget | undefined): BlueprintPoint {
    return targetOrUndefined?.pin.direction === "in" ? {x: at.x - nodeWidthOf(entry.title, entry.pins, editor.textMeasure), y: at.y} : at;
}

export function addPaletteNode(editor: BlueprintGraphEditing, entry: BlueprintPaletteEntry, at: BlueprintPoint, targetOrUndefined: BlueprintPinTarget | undefined): string | undefined {
    const key = `${DROP_COALESCE_PREFIX}${nextDrop++}`;
    const corner = nodeCornerFor(editor, entry, at, targetOrUndefined);
    const [id] = addNodes(editor, [{type: entry.type, at: [corner.x, corner.y], values: entry.values}], `Add ${entry.title}`, key);
    if (id === undefined || targetOrUndefined === undefined) {
        editor.endGesture(key);
        return id;
    }
    editor.afterNextReport(report => {
        const state = editor.state;
        const pins = report.nodes.find(node => node.id === id)?.pins;
        if (state !== undefined && pins !== undefined && nodeIdsOf(state).has(id)) {
            const connection = firstConnection(pins, id, targetOrUndefined, linksOf(state));
            if (connection !== undefined) connect(editor, connection, key);
        }
        editor.endGesture(key);
    });
    return id;
}
