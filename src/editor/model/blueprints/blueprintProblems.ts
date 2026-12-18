import type {BlueprintReport, BlueprintReportLines, BlueprintReportProblem} from "../../project/blueprintReportApi";

export function problemsByNode(report: BlueprintReport, nodeIds: ReadonlySet<string>): ReadonlyMap<string, readonly BlueprintReportProblem[]> {
    const byNode = new Map<string, BlueprintReportProblem[]>();
    for (const problem of report.problems) {
        const nodeId = problem.nodeId;
        if (nodeId === undefined || !nodeIds.has(nodeId)) continue;
        const listed = byNode.get(nodeId);
        if (listed === undefined) byNode.set(nodeId, [problem]);
        else listed.push(problem);
    }
    return byNode;
}

export function graphProblems(report: BlueprintReport, nodeIds: ReadonlySet<string>): readonly BlueprintReportProblem[] {
    return report.problems.filter(problem => problem.nodeId === undefined || !nodeIds.has(problem.nodeId));
}

export function nodeIdOfGeneratedLine(nodeMap: readonly BlueprintReportLines[], line: number): string | undefined {
    let narrowest: BlueprintReportLines | undefined;
    for (const lines of nodeMap) {
        if (line < lines.firstLine || line > lines.lastLine) continue;
        if (narrowest === undefined || lines.lastLine - lines.firstLine < narrowest.lastLine - narrowest.firstLine) narrowest = lines;
    }
    return narrowest?.nodeId;
}
