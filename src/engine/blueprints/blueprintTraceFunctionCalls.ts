import type {BlueprintTraceGraph} from "./blueprintTraceGraph";

const NO_CALLS = 0;
const ONE_CALL = 1;

export class TracedFunctionCalls {
    private readonly graphs: BlueprintTraceGraph[] = [];
    private readonly callerNodes: (string | undefined)[] = [];
    private depth = NO_CALLS;

    public get innermost(): BlueprintTraceGraph | undefined {
        return this.depth === NO_CALLS ? undefined : this.graphs[this.depth - ONE_CALL];
    }

    public enter(graph: BlueprintTraceGraph): void {
        this.graphs[this.depth] = graph;
        this.callerNodes[this.depth] = graph.current;
        this.depth++;
    }

    public leave(graph: BlueprintTraceGraph): void {
        let entered = this.depth - ONE_CALL;
        while (entered >= NO_CALLS && this.graphs[entered] !== graph) entered--;
        if (entered < NO_CALLS) return;
        graph.current = this.callerNodes[entered];
        this.depth = entered;
    }

    public clear(): void {
        this.depth = NO_CALLS;
    }
}
