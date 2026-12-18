import {parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import type {BlueprintDocument, BlueprintNode} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintReportNode, BlueprintReportProblem, BlueprintReportResponse} from "../../editor/project/blueprintReportApi";
import type {BlueprintCatalog} from "./blueprintCatalog";
import type {BlueprintBody} from "./blueprintGraphBodies";
import {blueprintNodeCategory, blueprintNodeTitle} from "./blueprintNodeLabels";
import {keyedPalette, keyedPaletteOf} from "./blueprintPaletteCache";
import type {KeyedPalette} from "./blueprintPaletteCache";
import {BLUEPRINT_NODES} from "./blueprintNodes";
import {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintProblem} from "./blueprintProblems";
import {BlueprintScope} from "./blueprintScope";
import {replayNoteOf} from "./blueprintPrediction";
import {NodeSettingsResolver} from "./blueprintSetup";
import {blueprintGeneratedFile} from "./blueprintsGenerator";
import {compileBlueprint} from "./compileBlueprint";

export const BLUEPRINT_DOCUMENT_SUBJECT = "document";
export const UNKNOWN_NODE_CATEGORY = "";

const NO_PALETTE = keyedPalette([]);

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function reportProblemOf(problem: BlueprintProblem): BlueprintReportProblem {
    const {nodeId, subject, message} = problem;
    return nodeId === undefined ? {subject, message} : {nodeId, subject, message};
}

function reportNodeOf(node: BlueprintNode, scope: BlueprintScope, body: BlueprintBody): BlueprintReportNode {
    const definition = BLUEPRINT_NODES.get(node.type);
    if (definition === undefined) return {id: node.id, title: node.type, category: UNKNOWN_NODE_CATEGORY, pins: []};
    const resolver = new NodeSettingsResolver(node, scope, new BlueprintProblems(scope.path), body);
    const pins = definition.pins(resolver);
    const shown: BlueprintReportNode = {id: node.id, title: blueprintNodeTitle(definition, node.values), category: blueprintNodeCategory(definition, node.values), pins: pins ?? []};
    const replay = pins === undefined ? undefined : replayNoteOf(definition, resolver.settings, scope);
    return replay === undefined ? shown : {...shown, replay};
}

function reportNodesOf(scope: BlueprintScope): BlueprintReportNode[] {
    return [scope.eventGraph, ...scope.functionBodies].flatMap(body => body.nodes.map(node => reportNodeOf(node, scope, body)));
}

function paletteFields(keyed: KeyedPalette, knownPaletteKeyOrUndefined: string | undefined): Pick<BlueprintReportResponse, "paletteKey" | "palette" | "components" | "systems"> {
    return keyed.key === knownPaletteKeyOrUndefined ? {paletteKey: keyed.key} : {paletteKey: keyed.key, palette: keyed.palette, components: keyed.components, systems: keyed.systems};
}

function unparsedReport(message: string, generatedFile: string, knownPaletteKeyOrUndefined: string | undefined): BlueprintReportResponse {
    return {...paletteFields(NO_PALETTE, knownPaletteKeyOrUndefined), nodes: [], problems: [{subject: BLUEPRINT_DOCUMENT_SUBJECT, message}], generatedFile, nodeMap: []};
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
        return unparsedReport(messageOf(error), generatedFile, knownPaletteKeyOrUndefined);
    }
    return parsedReport(document, path, catalog, generatedFile, knownPaletteKeyOrUndefined);
}
