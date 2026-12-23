import type {Entity} from "../../engine/core";
import type {EditorBlueprintTraceEvent, EditorEvent} from "../editorProtocol";
import {BlueprintDebugGraphs} from "./blueprintDebugGraphs";
import type {GraphDebug} from "./blueprintDebugGraphs";
import {BlueprintDebugTraces} from "./blueprintDebugTraces";
import type {BlueprintBreakpoint, BlueprintTraceValues} from "./blueprintDebugTraces";
import type {EditorNoticeLevel, EntityRemap} from "./editorSession";
import type {ProjectPlayWorld, ProjectWorldChange} from "./projectPlayWorld";
import {errorText} from "../../engine/debugging/errorText";

export type BlueprintDebugReport = (level: EditorNoticeLevel, text: string) => void;

export class BlueprintDebugSession {
    private readonly graphs = new BlueprintDebugGraphs();
    private readonly traces = new BlueprintDebugTraces();
    private readonly listeners = new Set<() => void>();
    private queue: Promise<void> = Promise.resolve();

    public constructor(private readonly world: ProjectPlayWorld, private readonly report: BlueprintDebugReport) {
    }

    public get hitBreakpoint(): BlueprintBreakpoint | undefined {
        return this.traces.hitBreakpoint;
    }

    public get watchedGraphs(): readonly string[] {
        return this.graphs.watched;
    }

    public debugEntityOf(graph: string): Entity | null {
        return this.graphs.debugOf(graph).entity;
    }

    public hasBreakpoint(graph: string, nodeId: string): boolean {
        return this.graphs.debugOf(graph).breakpoints.has(nodeId);
    }

    public traceOf(graph: string): EditorBlueprintTraceEvent | undefined {
        return this.traces.traceOf(graph);
    }

    public valuesOf(graph: string, nodeId: string): BlueprintTraceValues | undefined {
        return this.traces.valuesOf(graph, nodeId);
    }

    public ranThisTick(graph: string, nodeId: string): boolean {
        return this.traces.ranThisTick(graph, nodeId);
    }

    public settled(): Promise<void> {
        return this.queue;
    }

    public onChange(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    public watch(graph: string): Promise<void> {
        return this.configure(graph, this.graphs.debugOf(graph));
    }

    public setDebugEntity(graph: string, entity: Entity | null): Promise<void> {
        return this.configure(graph, {...this.graphs.debugOf(graph), entity});
    }

    public setBreakpoints(graph: string, nodeIds: readonly string[]): Promise<void> {
        return this.configure(graph, {...this.graphs.debugOf(graph), breakpoints: new Set(nodeIds)});
    }

    public toggleBreakpoint(graph: string, nodeId: string): Promise<void> {
        return this.configure(graph, this.graphs.withBreakpointToggled(graph, nodeId));
    }

    public unwatch(graph: string): Promise<void> {
        if (!this.graphs.delete(graph)) return this.queue;
        this.traces.forget(graph);
        this.changed();
        return this.send(() => this.world.request({op: "clearBlueprintDebug", graph}));
    }

    public receive(event: EditorEvent): void {
        if (this.traces.receive(event, graph => this.graphs.has(graph))) this.changed();
    }

    public worldChanged(change: ProjectWorldChange, remap: EntityRemap): void {
        this.traces.clear();
        this.graphs.worldChanged(change, remap);
        this.changed();
        if (change !== "stopped") for (const graph of this.graphs.watched) void this.sendDebug(graph);
    }

    private configure(graph: string, debug: GraphDebug): Promise<void> {
        this.graphs.set(graph, debug);
        this.changed();
        return this.sendDebug(graph);
    }

    private sendDebug(graph: string): Promise<void> {
        return this.send(async () => {
            const request = this.graphs.requestOf(graph);
            if (request !== undefined) await this.world.request(request);
        });
    }

    private send(request: () => Promise<unknown>): Promise<void> {
        const sent = this.queue.then(async () => {
            if (this.world.running) await request();
        }).catch(error => this.report("error", errorText(error)));
        this.queue = sent;
        return sent;
    }

    private changed(): void {
        for (const listener of this.listeners) listener();
    }
}
