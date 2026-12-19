import type {BlueprintProblemSeverity} from "../../editor/project/blueprintReportApi";

export interface BlueprintProblem {
    readonly path: string;
    readonly nodeId?: string;
    readonly subject: string;
    readonly message: string;
    readonly severity: BlueprintProblemSeverity;
}

export function describeBlueprintProblem(problem: BlueprintProblem): string {
    const place = problem.nodeId === undefined ? problem.path : `${problem.path} node ${problem.nodeId}`;
    return `${place}: ${problem.subject}: ${problem.message}`;
}

export function isBlueprintError(problem: BlueprintProblem): boolean {
    return problem.severity === "error";
}

export function isBlueprintWarning(problem: BlueprintProblem): boolean {
    return problem.severity === "warning";
}

export class BlueprintProblems {
    private readonly found: BlueprintProblem[] = [];

    public constructor(public readonly path: string) {
    }

    public get list(): readonly BlueprintProblem[] {
        return this.found;
    }

    public get anyErrors(): boolean {
        return this.found.some(isBlueprintError);
    }

    public graph(subject: string, message: string): void {
        this.found.push({path: this.path, subject, message, severity: "error"});
    }

    public node(nodeId: string, subject: string, message: string): void {
        this.nodeOfSeverity("error", nodeId, subject, message);
    }

    public nodeOfSeverity(severity: BlueprintProblemSeverity, nodeId: string, subject: string, message: string): void {
        this.found.push({path: this.path, nodeId, subject, message, severity});
    }
}
