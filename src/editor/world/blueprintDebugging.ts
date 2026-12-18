import {BlueprintTrace, NO_TRACED_TICK} from "../../engine/blueprints";
import type {BlueprintGraphSnapshot, BreakpointsMode} from "../../engine/blueprints";
import type {System, World} from "../../engine/core";
import type {BlueprintDebugState, EditorBlueprintSource, EditorBlueprintTraceEvent, SetBlueprintDebugRequest} from "../editorProtocol";

const NO_HIT_TICK = NO_TRACED_TICK;

function changeKey(snapshot: BlueprintGraphSnapshot): string {
    const hitTick = snapshot.hitBreakpoint === undefined ? NO_HIT_TICK : snapshot.tick;
    return JSON.stringify([snapshot.entity, snapshot.hitBreakpoint, hitTick, snapshot.nodes]);
}

function traceEvent(snapshot: BlueprintGraphSnapshot): EditorBlueprintTraceEvent {
    const event: EditorBlueprintTraceEvent = {kind: "blueprintTrace", graph: snapshot.graph, tick: snapshot.tick, entity: snapshot.entity, nodes: snapshot.nodes};
    return snapshot.hitBreakpoint === undefined ? event : {...event, hitBreakpoint: snapshot.hitBreakpoint};
}

export class BlueprintDebugging {
    private readonly sentKeys = new Map<string, string>();

    public constructor(private readonly world: World, private readonly post: (event: EditorBlueprintTraceEvent) => void) {
    }

    private get trace(): BlueprintTrace {
        return this.world.resources.getOrCreate(BlueprintTrace);
    }

    public attach(): void {
        this.world.resources.getOrCreate(BlueprintTrace);
    }

    public detach(): void {
        this.world.resources.tryGet(BlueprintTrace)?.forgetSystems();
        this.world.resources.remove(BlueprintTrace);
        this.sentKeys.clear();
    }

    public watch(request: SetBlueprintDebugRequest): BlueprintDebugState {
        const trace = this.trace;
        trace.watch(request.graph, request.entity, request.breakpoints);
        if (!this.sentKeys.has(request.graph)) this.sentKeys.set(request.graph, changeKey(trace.graphNamed(request.graph).snapshot()));
        return this.state();
    }

    public unwatch(graph: string): BlueprintDebugState {
        this.trace.unwatch(graph);
        this.sentKeys.delete(graph);
        return this.state();
    }

    public beginTick(tick: number, breakpointsMode: BreakpointsMode): void {
        this.trace.beginTick(tick, breakpointsMode);
    }

    public get hitBreakpoint(): boolean {
        return this.trace.hitBreakpoint() !== undefined;
    }

    public stopped(): void {
        this.trace.beginTick(NO_TRACED_TICK, "ignored");
    }

    public flush(): void {
        const trace = this.world.resources.tryGet(BlueprintTrace);
        if (trace === undefined) return;
        for (const graph of trace.watchedGraphs()) {
            const snapshot = graph.snapshot();
            const key = changeKey(snapshot);
            if (this.sentKeys.get(graph.graph) === key) continue;
            this.sentKeys.set(graph.graph, key);
            this.post(traceEvent(snapshot));
        }
    }

    public takeFailureSource(system: System): EditorBlueprintSource | undefined {
        const graph = this.world.resources.tryGet(BlueprintTrace)?.takeFailingGraph(system);
        if (graph?.path === undefined) return undefined;
        return {graph: graph.graph, path: graph.path, nodeId: graph.current ?? null};
    }

    private state(): BlueprintDebugState {
        return {graphs: this.trace.watchedGraphs().map(graph => graph.graph)};
    }
}
