import type {Entity} from "../core/entity";
import {Resource} from "../core/resource";
import type {System} from "../core/system";
import {BlueprintTraceGraph} from "./blueprintTraceGraph";
import type {BreakpointsMode} from "./blueprintTraceGraph";

export class BlueprintTrace extends Resource {
    private readonly graphs = new Map<string, BlueprintTraceGraph>();

    public graphFor(system: System, graph: string, path: string): BlueprintTraceGraph {
        const traced = this.graphNamed(graph);
        traced.system = system;
        traced.path = path;
        traced.current = undefined;
        return traced;
    }

    public graphNamed(graph: string): BlueprintTraceGraph {
        let traced = this.graphs.get(graph);
        if (traced === undefined) this.graphs.set(graph, traced = new BlueprintTraceGraph(graph));
        return traced;
    }

    public graphOfSystem(system: System): BlueprintTraceGraph | undefined {
        for (const traced of this.graphs.values()) if (traced.system === system) return traced;
        return undefined;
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

    public clearTicks(): void {
        for (const traced of this.graphs.values()) traced.clearTick();
    }

    public hitBreakpoint(): BlueprintTraceGraph | undefined {
        for (const traced of this.graphs.values()) if (traced.hitBreakpoint !== undefined) return traced;
        return undefined;
    }
}
