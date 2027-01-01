import {parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import type {BlueprintDocument, BlueprintNode} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintReportNode, BlueprintReportProblem, BlueprintReportResponse} from "../../editor/project/blueprintReportApi";
import type {BlueprintCatalog} from "./blueprintCatalog";
import type {BlueprintBody} from "./blueprintGraphBodies";
import {blueprintNodeCategory, blueprintNodeTitle} from "./blueprintNodeLabels";
import {keyedPalette, keyedPaletteOf} from "./blueprintPaletteCache";
import type {KeyedPalette} from "./blueprintPaletteCache";
import type {NodeSettings} from "./blueprintNodeDefinition";
import {BLUEPRINT_NODES} from "./blueprintNodes";
import {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintProblem} from "./blueprintProblems";
import {BlueprintScope} from "./blueprintScope";
import {nodesRunOnlyByBegin, replayNoteOf} from "./blueprintPrediction";
import type {ChainedNode} from "./blueprintPrediction";
import {NodeSettingsResolver} from "./blueprintSetup";
import {blueprintGeneratedFile} from "./blueprintsGenerator";
import {compileBlueprint} from "./compileBlueprint";
import {errorText} from "../../engine/debugging/errorText";

export const BLUEPRINT_DOCUMENT_SUBJECT = "document";
export const UNKNOWN_NODE_CATEGORY = "";

const NO_PALETTE = keyedPalette([]);
const NO_NODES: ReadonlySet<string> = new Set<string>();

interface ResolvedReportNode extends ChainedNode {
    readonly settings: NodeSettings | undefined;
}

function reportProblemOf(problem: BlueprintProblem): BlueprintReportProblem {
    const {nodeId, subject, message, severity} = problem;
    return nodeId === undefined ? {subject, message, severity} : {nodeId, subject, message, severity};
}

function chainedNodeOf(node: BlueprintNode, scope: BlueprintScope, body: BlueprintBody): ResolvedReportNode {
    const definition = BLUEPRINT_NODES.get(node.type);
    if (definition === undefined) return {node, definition, pins: undefined, settings: undefined};
    const resolver = new NodeSettingsResolver(node, scope, new BlueprintProblems(scope.path), body);
    return {node, definition, pins: definition.pins(resolver), settings: resolver.settings};
}

function reportNodeOf(resolved: ResolvedReportNode, scope: BlueprintScope, beginOnly: ReadonlySet<string>): BlueprintReportNode {
    const {node, definition, pins, settings} = resolved;
    if (definition === undefined || settings === undefined) return {id: node.id, title: node.type, category: UNKNOWN_NODE_CATEGORY, pins: []};
    const labelled: BlueprintReportNode = {id: node.id, title: blueprintNodeTitle(definition, node.values), category: blueprintNodeCategory(definition, node.values), pins: pins ?? []};
    const shown = definition.description === undefined ? labelled : {...labelled, description: definition.description};
    const replay = pins === undefined ? undefined : replayNoteOf(definition, settings, scope, beginOnly.has(node.id));
    return replay === undefined ? shown : {...shown, replay};
}

function reportNodesOf(scope: BlueprintScope): BlueprintReportNode[] {
    return [scope.eventGraph, ...scope.functionBodies].flatMap(body => {
        const resolved = body.nodes.map(node => chainedNodeOf(node, scope, body));
        const beginOnly = body.kind === "events" ? nodesRunOnlyByBegin(resolved, body.links) : NO_NODES;
        return resolved.map(each => reportNodeOf(each, scope, beginOnly));
    });
}

function paletteFields(keyed: KeyedPalette, knownPaletteKeyOrUndefined: string | undefined): Pick<BlueprintReportResponse, "paletteKey" | "palette" | "components" | "systems"> {
    return keyed.key === knownPaletteKeyOrUndefined ? {paletteKey: keyed.key} : {paletteKey: keyed.key, palette: keyed.palette, components: keyed.components, systems: keyed.systems};
}

function unparsedReport(message: string, generatedFile: string, knownPaletteKeyOrUndefined: string | undefined): BlueprintReportResponse {
    return {...paletteFields(NO_PALETTE, knownPaletteKeyOrUndefined), nodes: [], problems: [{subject: BLUEPRINT_DOCUMENT_SUBJECT, message, severity: "error"}], generatedFile, nodeMap: []};
}

function parsedReport(document: BlueprintDocument, path: string, catalog: BlueprintCatalog, generatedFile: string, knownPaletteKeyOrUndefined: string | undefined): BlueprintReportResponse {
    const compiled = compileBlueprint(document, catalog, path);
    const nodeScope = new BlueprintScope(document, catalog, path);
    return {
        ...paletteFields(keyedPaletteOf(document, catalog, path), knownPaletteKeyOrUndefined),
        nodes: reportNodesOf(nodeScope),
        problems: compiled.problems.map(reportProblemOf),
        generatedFile,
        nodeMap: compiled.nodeMap,
    };
}

export function blueprintReportOf(text: string, path: string, catalog: BlueprintCatalog, knownPaletteKeyOrUndefined: string | undefined): BlueprintReportResponse {
    const generatedFile = blueprintGeneratedFile(path);
    let document: BlueprintDocument;
    try {
        document = parseBlueprintFile(text, path);
    } catch (error) {
        return unparsedReport(errorText(error), generatedFile, knownPaletteKeyOrUndefined);
    }
    return parsedReport(document, path, catalog, generatedFile, knownPaletteKeyOrUndefined);
}
