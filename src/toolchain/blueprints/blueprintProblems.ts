export interface BlueprintProblem {
    readonly path: string;
    readonly nodeId?: string;
    readonly subject: string;
    readonly message: string;
}

export function describeBlueprintProblem(problem: BlueprintProblem): string {
    const place = problem.nodeId === undefined ? problem.path : `${problem.path} node ${problem.nodeId}`;
    return `${place}: ${problem.subject}: ${problem.message}`;
}

export class BlueprintProblems {
    private readonly found: BlueprintProblem[] = [];

    public constructor(public readonly path: string) {
    }

    public get list(): readonly BlueprintProblem[] {
        return this.found;
    }

    public get any(): boolean {
        return this.found.length > 0;
    }

    public graph(subject: string, message: string): void {
        this.found.push({path: this.path, subject, message});
    }

    public node(nodeId: string, subject: string, message: string): void {
        this.found.push({path: this.path, nodeId, subject, message});
    }
}
