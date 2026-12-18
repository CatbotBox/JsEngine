import type {Entity} from "../core/entity";
import {Resource} from "../core/resource";
import type {System} from "../core/system";
import {TracedFunctionCalls} from "./blueprintTraceFunctionCalls";
import {BlueprintTraceGraph} from "./blueprintTraceGraph";
import type {BreakpointsMode} from "./blueprintTraceGraph";

export class BlueprintTrace extends Resource {
    private readonly graphs = new Map<string, BlueprintTraceGraph>();
    private readonly functionCalls = new TracedFunctionCalls();

    public graphFor(system: System, graph: string, path: string): BlueprintTraceGraph {
        const traced = this.graphNamed(graph);
        traced.system = system;
        traced.path = path;
        traced.current = undefined;
        this.functionCalls.clear();
        return traced;
    }

    public enterFunction(graph: string, path: string): BlueprintTraceGraph {
        const traced = this.graphNamed(graph);
        traced.path = path;
        this.functionCalls.enter(traced);
        return traced;
    }

    public graphNamed(graph: string): BlueprintTraceGraph {
        let traced = this.graphs.get(graph);
        if (traced === undefined) this.graphs.set(graph, traced = new BlueprintTraceGraph(graph, this.functionCalls));
        return traced;
    }

    public graphOfSystem(system: System): BlueprintTraceGraph | undefined {
        for (const traced of this.graphs.values()) if (traced.system === system) return traced;
        return undefined;
    }

    public takeFailingGraph(system: System): BlueprintTraceGraph | undefined {
        const failing = this.functionCalls.innermost ?? this.graphOfSystem(system);
        this.functionCalls.clear();
        return failing;
    }

    public forgetSystems(): void {
        for (const traced of this.graphs.values()) traced.system = undefined;
    }

    public watch(graph: string, debugEntityOrNullForFirstOwner: Entity | null, breakpoints: readonly string[]): void {
        this.graphNamed(graph).watch(debugEntityOrNullForFirstOwner, breakpoints);
    }

    public unwatch(graph: string): void {
        this.graphs.get(graph)?.unwatch();
    }

    public watchedGraphs(): BlueprintTraceGraph[] {
        return [...this.graphs.values()].filter(traced => traced.isWatched);
    }

    public beginTick(tick: number, breakpointsMode: BreakpointsMode): void {
        for (const traced of this.graphs.values()) if (traced.isWatched) traced.beginTick(tick, breakpointsMode);
    }

    public hitBreakpoint(): BlueprintTraceGraph | undefined {
        for (const traced of this.graphs.values()) if (traced.hitBreakpoint !== undefined) return traced;
        return undefined;
    }
}
