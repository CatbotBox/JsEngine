import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import {blueprintValueExpectation, isBlueprintValueType, pinReference, setLiteral, setSetting} from "../../model/blueprints";
import type {BlueprintNode, BlueprintNodeLayout, BlueprintReport, BlueprintReportPin} from "../../model/blueprints";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import {detailsLine, detailsText} from "./blueprintDetailsBuild";
import {editedSettingsOf, interopDetailsKey} from "./blueprintInteropDetails";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {literalFieldOf, shownLiteralOf, storedLiteralOf} from "./blueprintLiteralFields";
import type {BlueprintLiteral} from "./blueprintLiteralFields";
import {problemText} from "./blueprintShownNodes";

export const BLUEPRINT_COUNT_SETTING = "count";
export const BLUEPRINT_INPUTS_HEADING = "Inputs";
export const NO_BLUEPRINT_LITERALS_TEXT = "No unlinked inputs take a value";

const UNREPORTED_CATEGORY = "Waiting for its report";
const PLACE_SEPARATOR = ", node ";
const COUNT_FIELD: EditorFieldDescription = {key: BLUEPRINT_COUNT_SETTING, kind: "integer"};

interface LiteralPin {
    readonly pin: BlueprintReportPin;
    readonly field: EditorFieldDescription;
}

function literalPinsOf(node: BlueprintNodeLayout, linkedInputs: ReadonlySet<string>): readonly LiteralPin[] {
    return node.pins.flatMap(placed => {
        const field = placed.pin.direction === "in" && !linkedInputs.has(pinReference(placed.end)) ? literalFieldOf(placed.pin.name, placed.pin.type) : undefined;
        return field === undefined ? [] : [{pin: placed.pin, field}];
    });
}

export function nodeDetailsKey(node: BlueprintNodeLayout, stored: BlueprintNode, linkedInputs: ReadonlySet<string>, problems: readonly string[]): string {
    const edited = editedSettingsOf(stored);
    const settings = Object.entries(stored.values).filter(([key]) => !edited.includes(key) && !node.pins.some(placed => placed.pin.name === key));
    return JSON.stringify([node.id, node.title, node.category, node.pins.map(placed => placed.pin), literalPinsOf(node, linkedInputs).map(literal => literal.pin.name), settings, interopDetailsKey(stored), problems]);
}

function commitWarning(build: BlueprintDetailsBuild, name: string, type: string): undefined {
    build.workspace.notice("warn", `${name} takes ${isBlueprintValueType(type) ? blueprintValueExpectation(type) : type}`);
    return undefined;
}

export function buildNodeDetails(build: BlueprintDetailsBuild, root: Entity, node: BlueprintNodeLayout, stored: BlueprintNode, linkedInputs: ReadonlySet<string>, problems: readonly string[]): Entity[] {
    const {builder, look, canvas, form, refreshers} = build, editor = canvas.editor;
    const typeName = `blueprint.node.${node.id}`;
    const valueOf = (key: string, fallback?: BlueprintLiteral): BlueprintLiteral | undefined => editor.document?.nodes.find(candidate => candidate.id === node.id)?.values[key] ?? fallback;
    const parts = [detailsLine(build, root, "title", node.title), detailsLine(build, root, "place", (node.reported ? node.category : UNREPORTED_CATEGORY) + PLACE_SEPARATOR + node.id, look.note)];
    const literals = literalPinsOf(node, linkedInputs);
    parts.push(detailsLine(build, root, "inputsHeading", BLUEPRINT_INPUTS_HEADING, look.note));
    if (literals.length === 0) parts.push(detailsText(build, root, "noInputs", NO_BLUEPRINT_LITERALS_TEXT, look.note));
    const pinOf = (key: string): BlueprintReportPin => literals.find(literal => literal.pin.name === key)!.pin;
    const shownOf = (pin: BlueprintReportPin): EditorFieldValue => shownLiteralOf(pin.type, valueOf(pin.name, pin.fallback));
    const literalCommit = (pin: BlueprintReportPin): FieldValueCommit => async (_before, after, coalesceKey) => {
        const value = storedLiteralOf(pin.type, after[0]);
        if (value === undefined) return commitWarning(build, pin.name, pin.type);
        return setLiteral(editor, node.id, pin.name, value, coalesceKey) ? [shownLiteralOf(pin.type, value)] : undefined;
    };
    if (literals.length > 0) parts.push(...builder.rows(root, typeName, {
        typeName,
        fields: literals.map(literal => literal.field),
        valuesOf: key => [shownOf(pinOf(key))],
        commitOf: field => literalCommit(pinOf(field.key)),
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
    }));
    for (const {pin} of literals) refreshers.push(() => form.show(typeName, pin.name, [shownOf(pin)]));
    if (typeof stored.values[BLUEPRINT_COUNT_SETTING] === "number") {
        parts.push(...builder.rows(root, `${typeName}.settings`, {
            typeName: `${typeName}.settings`,
            fields: [COUNT_FIELD],
            valuesOf: key => [shownLiteralOf(COUNT_FIELD.kind, valueOf(key))],
            commitOf: () => async (_before, after) => {
                const count = storedLiteralOf(COUNT_FIELD.kind, after[0]);
                if (count === undefined) return commitWarning(build, BLUEPRINT_COUNT_SETTING, COUNT_FIELD.kind);
                return setSetting(editor, node.id, BLUEPRINT_COUNT_SETTING, count) ? [count] : undefined;
            },
            endGesture: coalesceKey => editor.endGesture(coalesceKey),
        }));
        refreshers.push(() => form.show(`${typeName}.settings`, BLUEPRINT_COUNT_SETTING, [shownLiteralOf(COUNT_FIELD.kind, valueOf(BLUEPRINT_COUNT_SETTING))]));
    }
    const edited = editedSettingsOf(stored);
    Object.entries(stored.values).filter(([key]) => key !== BLUEPRINT_COUNT_SETTING && !edited.includes(key) && !node.pins.some(placed => placed.pin.name === key))
        .forEach(([key, value], index) => parts.push(detailsText(build, root, `setting${index}`, `${key}: ${JSON.stringify(value)}`, look.note)));
    problems.forEach((problem, index) => parts.push(detailsText(build, root, `problem${index}`, problem, look.problem)));
    return parts;
}

export function nodeProblemTexts(reportOrNone: BlueprintReport | undefined, nodeId: string): readonly string[] {
    return reportOrNone?.problems.filter(problem => problem.nodeId === nodeId).map(problemText) ?? [];
}
