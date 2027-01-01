import type {Entity} from "@jsengine/engine/core";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import {blueprintProblemText, blueprintValueExpectation, commitLiteralPick, entityPicksOf, flagSettingsOf, graphPaletteOf, isBlueprintValueType, isEntityPinType, pinReference, REPLAY_TEXTS, setLiteral, severityOfReportProblem, shownLiteralValue} from "../../model/blueprints";
import type {BlueprintNode, BlueprintNodeLayout, BlueprintProblemSeverity, BlueprintReport, BlueprintReportPin} from "../../model/blueprints";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import {NO_REFERENCE_LABEL} from "../../model/referenceChoices";
import {detailsText} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildSection, detailsRows} from "./blueprintDetailsSections";
import {interopDetailsKey} from "./blueprintInteropDetails";
import {literalFieldOf, shownLiteralOf, storedLiteralOf} from "./blueprintLiteralFields";
import {problemColorOf} from "./blueprintLook";
import {blueprintNamePickerDrawer} from "./blueprintNamePicker";
import {buildNodeSettings, shownSettingKeysOf} from "./blueprintNodeSettingDetails";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";
import type {PickerChoice} from "./pickerDrawer";

export const NODE_SECTION_KEY = "node";
export const INPUTS_SECTION_KEY = "inputs";
export const BLUEPRINT_INPUTS_HEADING = "Inputs";
export const NO_BLUEPRINT_LITERALS_TEXT = "No unlinked inputs take a value";

const UNREPORTED_CATEGORY = "Waiting for its report";
const PLACE_SEPARATOR = ", node ";
const ENTITY_PICK_PLACEHOLDER = "Search";

export interface ShownNodeProblem {
    readonly text: string;
    readonly severity: BlueprintProblemSeverity;
}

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

export function nodeDetailsKey(node: BlueprintNodeLayout, stored: BlueprintNode, linkedInputs: ReadonlySet<string>, problems: readonly ShownNodeProblem[]): string {
    const flags = flagSettingsOf(stored.type), settings = shownSettingKeysOf(node, stored, Object.keys(stored.values)).filter(key => !flags.includes(key)).map(key => [key, stored.values[key]]);
    return JSON.stringify([node.id, node.title, node.category, node.replay, node.description, node.pins.map(placed => placed.pin), literalPinsOf(node, linkedInputs).map(literal => literal.pin.name), settings, interopDetailsKey(stored), problems]);
}

function commitWarning(build: BlueprintDetailsBuild, name: string, type: string): undefined {
    build.workspace.notice("warn", `${name} takes ${isBlueprintValueType(type) ? blueprintValueExpectation(type) : type}`);
    return undefined;
}

function entityCommit(build: BlueprintDetailsBuild, nodeId: string, pin: BlueprintReportPin, chosen: SceneJsonValue | undefined): undefined {
    const editor = build.canvas.editor, pick = entityPicksOf(graphPaletteOf(editor)).find(each => each.kind === chosen);
    if (pick !== undefined) commitLiteralPick(editor, {nodeId, pin: pin.name}, pick);
    return undefined;
}

function entityPinDrawer(context: DrawerContext, build: BlueprintDetailsBuild, values: readonly EditorFieldValue[]): InspectorDrawer {
    const choices = (): readonly PickerChoice[] => entityPicksOf(graphPaletteOf(build.canvas.editor)).map(pick => ({label: pick.label, value: pick.kind}));
    return blueprintNamePickerDrawer(context, {placeholder: ENTITY_PICK_PLACEHOLDER, emptyLabel: NO_REFERENCE_LABEL, choices}, values);
}

function buildNodeSummary(build: BlueprintDetailsBuild, parent: Entity, node: BlueprintNodeLayout, problems: readonly ShownNodeProblem[]): Entity[] {
    const look = build.look;
    const parts = [detailsText(build, parent, "place", (node.reported ? node.category : UNREPORTED_CATEGORY) + PLACE_SEPARATOR + node.id, look.note)];
    if (node.description !== undefined) parts.push(detailsText(build, parent, "description", node.description, look.note));
    if (node.replay !== undefined) parts.push(detailsText(build, parent, "replay", REPLAY_TEXTS[node.replay], look.note));
    problems.forEach((problem, index) => parts.push(detailsText(build, parent, `problem${index}`, problem.text, problemColorOf(look, problem.severity))));
    return parts;
}

function buildLiterals(build: BlueprintDetailsBuild, parent: Entity, node: BlueprintNodeLayout, literals: readonly LiteralPin[]): Entity[] {
    const {canvas, form, refreshers} = build, editor = canvas.editor;
    if (literals.length === 0) return [detailsText(build, parent, "noInputs", NO_BLUEPRINT_LITERALS_TEXT, build.look.note)];
    const typeName = `blueprint.node.${node.id}`;
    const valueOf = (key: string): SceneJsonValue | undefined => editor.document?.nodes.find(candidate => candidate.id === node.id)?.values[key];
    const pinOf = (key: string): BlueprintReportPin => literals.find(literal => literal.pin.name === key)!.pin;
    const shownOf = (pin: BlueprintReportPin): EditorFieldValue => shownLiteralOf(pin.type, shownLiteralValue(pin.type, valueOf(pin.name), pin.fallback));
    const literalCommit = (pin: BlueprintReportPin): FieldValueCommit => async (_before, after, coalesceKey) => {
        if (isEntityPinType(pin.type)) return entityCommit(build, node.id, pin, after[0]);
        const value = storedLiteralOf(pin.type, after[0]);
        if (value === undefined) return commitWarning(build, pin.name, pin.type);
        return setLiteral(editor, node.id, pin.name, value, coalesceKey) ? [shownLiteralOf(pin.type, value)] : undefined;
    };
    for (const {pin} of literals) refreshers.push(() => form.show(typeName, pin.name, [shownOf(pin)]));
    return detailsRows(build, parent, typeName, {
        typeName,
        fields: literals.map(literal => literal.field),
        valuesOf: key => [shownOf(pinOf(key))],
        commitOf: field => literalCommit(pinOf(field.key)),
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
        labelOrNoneOf: field => field.key,
        drawerOf: (context, values) => isEntityPinType(pinOf(context.field.key).type) ? entityPinDrawer(context, build, values) : undefined,
    });
}

export function buildNodeDetails(build: BlueprintDetailsBuild, root: Entity, node: BlueprintNodeLayout, stored: BlueprintNode, linkedInputs: ReadonlySet<string>, problems: readonly ShownNodeProblem[]): Entity[] {
    const literals = literalPinsOf(node, linkedInputs);
    return [
        buildSection(build, root, {key: NODE_SECTION_KEY, heading: node.title, addOrNone: undefined}, content => buildNodeSummary(build, content, node, problems)),
        buildSection(build, root, {key: INPUTS_SECTION_KEY, heading: BLUEPRINT_INPUTS_HEADING, addOrNone: undefined}, content => buildLiterals(build, content, node, literals)),
        ...buildNodeSettings(build, root, node, stored),
    ];
}

export function shownNodeProblemsOf(reportOrNone: BlueprintReport | undefined, nodeId: string): readonly ShownNodeProblem[] {
    return reportOrNone?.problems.filter(problem => problem.nodeId === nodeId).map(problem => ({text: blueprintProblemText(problem, "onItsNode"), severity: severityOfReportProblem(problem)})) ?? [];
}
