import {parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import type {BlueprintDocument, BlueprintNode} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintReport, BlueprintReportNode, BlueprintReportProblem} from "../../editor/project/blueprintReportApi";
import type {BlueprintCatalog} from "./blueprintCatalog";
import {blueprintNodeTitle, blueprintPaletteOf} from "./blueprintPalette";
import {BLUEPRINT_NODES} from "./blueprintNodes";
import {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintProblem} from "./blueprintProblems";
import {BlueprintScope} from "./blueprintScope";
import {NodeSettingsResolver} from "./blueprintSetup";
import {blueprintGeneratedFile} from "./blueprintsGenerator";
import {compileBlueprint} from "./compileBlueprint";

export const BLUEPRINT_DOCUMENT_SUBJECT = "document";
export const UNKNOWN_NODE_CATEGORY = "";

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function reportProblemOf(problem: BlueprintProblem): BlueprintReportProblem {
    const {nodeId, subject, message} = problem;
    return nodeId === undefined ? {subject, message} : {nodeId, subject, message};
}

function reportNodeOf(node: BlueprintNode, scope: BlueprintScope): BlueprintReportNode {
    const definition = BLUEPRINT_NODES.get(node.type);
    if (definition === undefined) return {id: node.id, title: node.type, category: UNKNOWN_NODE_CATEGORY, pins: []};
    const pins = definition.pins(new NodeSettingsResolver(node, scope, new BlueprintProblems(scope.path)));
    return {id: node.id, title: blueprintNodeTitle(definition, node.values), category: definition.category, pins: pins ?? []};
}

function unparsedReport(message: string, generatedFile: string): BlueprintReport {
    return {palette: [], nodes: [], problems: [{subject: BLUEPRINT_DOCUMENT_SUBJECT, message}], generatedFile, nodeMap: []};
}

function parsedReport(document: BlueprintDocument, path: string, catalog: BlueprintCatalog, generatedFile: string): BlueprintReport {
    const compiled = compileBlueprint(document, catalog, path);
    const nodeScope = new BlueprintScope(document, catalog, path);
    return {
        palette: blueprintPaletteOf(new BlueprintScope(document, catalog, path)),
        nodes: document.nodes.map(node => reportNodeOf(node, nodeScope)),
        problems: compiled.problems.map(reportProblemOf),
        generatedFile,
        nodeMap: compiled.nodeMap,
    };
}

export function blueprintReportOf(text: string, path: string, catalog: BlueprintCatalog): BlueprintReport {
    const generatedFile = blueprintGeneratedFile(path);
    let document: BlueprintDocument;
    try {
        document = parseBlueprintFile(text, path);
    } catch (error) {
        return unparsedReport(messageOf(error), generatedFile);
    }
    return parsedReport(document, path, catalog, generatedFile);
}
