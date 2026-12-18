import type {EditorBlueprintNodeTrace, EditorBlueprintTraceEvent, EditorBlueprintTraceValue, EditorEvent} from "../editorProtocol";

export type BlueprintTraceValues = {readonly [pin: string]: EditorBlueprintTraceValue};

export interface BlueprintBreakpoint {
    readonly graph: string;
    readonly nodeId: string;
}

const NO_RUNS = 0;

export class BlueprintDebugTraces {
    private readonly traces = new Map<string, EditorBlueprintTraceEvent>();
    private hit: BlueprintBreakpoint | undefined;

    public get hitBreakpoint(): BlueprintBreakpoint | undefined {
        return this.hit;
    }

    public traceOf(graph: string): EditorBlueprintTraceEvent | undefined {
        return this.traces.get(graph);
    }

    public valuesOf(graph: string, nodeId: string): BlueprintTraceValues | undefined {
        return this.nodeOf(graph, nodeId)?.values;
    }

    public ranThisTick(graph: string, nodeId: string): boolean {
        return (this.nodeOf(graph, nodeId)?.runs ?? NO_RUNS) > NO_RUNS;
    }

    public receive(event: EditorEvent, isWatched: (graph: string) => boolean): boolean {
        if (event.kind === "modeChanged" && event.mode !== "paused" && this.hit !== undefined) {
            this.hit = undefined;
            return true;
        }
        if (event.kind !== "blueprintTrace" || !isWatched(event.graph)) return false;
        this.traces.set(event.graph, event);
        if (event.hitBreakpoint !== undefined) this.hit = {graph: event.graph, nodeId: event.hitBreakpoint};
        else if (this.hit?.graph === event.graph) this.hit = undefined;
        return true;
    }

    public forget(graph: string): void {
        this.traces.delete(graph);
        if (this.hit?.graph === graph) this.hit = undefined;
    }

    public clear(): void {
        this.traces.clear();
        this.hit = undefined;
    }

    private nodeOf(graph: string, nodeId: string): EditorBlueprintNodeTrace | undefined {
        return this.traces.get(graph)?.nodes.find(node => node.id === nodeId);
    }
}
