import type {BlueprintPaletteEntry} from "../../project/blueprintReportApi";
import {CUSTOM_EVENT_TYPE, EVENT_SETTING, freshEventName, PARAMETERS_SETTING} from "./blueprintCustomEventEdits";
import {addNodes, connect} from "./blueprintGraphActions";
import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import type {BlueprintPoint} from "./blueprintGeometry";
import {linksOf, nodeIdsOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {nodeWidthOf} from "./blueprintNodeWidths";
import {firstConnection} from "./blueprintPalette";
import {EXEC_PIN_TYPE} from "./blueprintPinRules";
import type {BlueprintPinTarget} from "./blueprintPinRules";
import {EVENT_GRAPH} from "./blueprintShownGraph";

const DROP_COALESCE_PREFIX = "blueprint.paletteDrop:";

export const CUSTOM_EVENT_TITLE = "Custom Event";
export const CUSTOM_EVENT_CATEGORY = "Events";

const NO_ENTRIES: readonly BlueprintPaletteEntry[] = [];
const EXEC_THEN = "then";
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

export function graphPaletteOf(editor: BlueprintGraphEditing): readonly BlueprintPaletteEntry[] {
    const palette = editor.report?.palette ?? NO_ENTRIES, state = editor.fileState;
    if (state === undefined || editor.graph !== EVENT_GRAPH) return palette;
    const events = palette.findIndex(entry => entry.category === CUSTOM_EVENT_CATEGORY), at = events === NOT_FOUND ? palette.length : events;
    return [...palette.slice(0, at), customEventPaletteEntry(state), ...palette.slice(at)];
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
