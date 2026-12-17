import type {SceneJsonObject} from "@jsengine/engine/scene";
import {isNodeSelected, problemsByNode} from "../../model/blueprints";
import type {BlueprintDocument, BlueprintEditor, BlueprintGraphLayout, BlueprintReportProblem} from "../../model/blueprints";
import type {ShownBlueprintDebug} from "./blueprintDebugging";
import type {BlueprintNodeFacts} from "./blueprintShownNodes";

const NO_PROBLEMS: readonly BlueprintReportProblem[] = [];
const NO_VALUES: SceneJsonObject = {};

export function nodeFactsOf(editor: BlueprintEditor, document: BlueprintDocument, layout: BlueprintGraphLayout, debug: ShownBlueprintDebug): (nodeId: string) => BlueprintNodeFacts {
    const report = editor.report;
    const problems = report === undefined ? undefined : problemsByNode(report, new Set(layout.byId.keys()));
    const linkedOutputs = new Set(document.links.map(link => link[0])), linkedInputs = new Set(document.links.map(link => link[1]));
    const values = new Map(document.nodes.map(node => [node.id, node.values]));
    return nodeId => ({
        values: values.get(nodeId) ?? NO_VALUES, linkedInputs, linkedOutputs, selected: isNodeSelected(editor.selection, nodeId), problems: problems?.get(nodeId) ?? NO_PROBLEMS,
        ran: debug.ran(nodeId), hit: debug.hitNodeId === nodeId, breakpoint: debug.hasBreakpoint(nodeId), traced: debug.valuesOf(nodeId),
    });
}
