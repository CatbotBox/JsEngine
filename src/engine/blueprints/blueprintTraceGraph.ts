import type {Entity} from "../core/entity";
import type {System} from "../core/system";
import {TracedFunctionCalls} from "./blueprintTraceFunctionCalls";
import {BlueprintNodeTrace} from "./blueprintTraceNodes";
import type {BlueprintGraphSnapshot} from "./blueprintTraceNodes";
import {plainTraceValue} from "./blueprintTraceValues";

export type BreakpointsMode = "armed" | "ignored";

export const NO_TRACED_TICK = 0;

export class BlueprintTraceGraph {
    public path: string | undefined = undefined;
    public system: System | undefined = undefined;
    public current: string | undefined = undefined;
    public readonly rowCallbacks = new WeakMap<object, unknown>();
    private watched = false;
    private debugEntity: Entity | null = null;
    private breakpoints: ReadonlySet<string> = new Set();
    private breakpointsMode: BreakpointsMode = "ignored";
    private tick = NO_TRACED_TICK;
    private entity: Entity | null = null;
    private recording = false;
    private hit: string | undefined = undefined;
    private readonly nodes = new Map<string, BlueprintNodeTrace>();

    public constructor(public readonly graph: string, public readonly functionCalls: TracedFunctionCalls = new TracedFunctionCalls()) {
    }

    public get isWatched(): boolean {
        return this.watched;
    }

    public get hitBreakpoint(): string | undefined {
        return this.hit;
    }

    public watch(debugEntityOrNullForFirstOwner: Entity | null, breakpoints: readonly string[]): void {
        this.watched = true;
        this.debugEntity = debugEntityOrNullForFirstOwner;
        this.breakpoints = new Set(breakpoints);
    }

    public unwatch(): void {
        this.watched = false;
        this.debugEntity = null;
        this.breakpoints = new Set();
        this.clearTick();
    }

    public beginTick(tick: number, breakpointsMode: BreakpointsMode): void {
        this.clearTick();
        this.tick = tick;
        this.breakpointsMode = breakpointsMode;
    }

    public clearTick(): void {
        this.entity = null;
        this.recording = false;
        this.hit = undefined;
        this.nodes.clear();
    }

    public beginRow(entity: Entity): void {
        if (!this.watched) return;
        if (this.debugEntity === null && this.entity === null) this.entity = entity;
        else if (this.debugEntity !== null && entity === this.debugEntity) this.entity = entity;
        this.recording = entity === this.entity;
    }

    public endRow(): void {
        this.recording = false;
        this.current = undefined;
    }

    public ran(nodeId: string): void {
        this.current = nodeId;
        if (!this.recording) return;
        this.node(nodeId).runs++;
        if (this.hit === undefined && this.breakpointsMode === "armed" && this.breakpoints.has(nodeId)) this.hit = nodeId;
    }

    public record(nodeId: string, pin: string, value: unknown): void {
        if (this.recording) this.node(nodeId).values.set(pin, plainTraceValue(value));
    }

    public snapshot(): BlueprintGraphSnapshot {
        const nodes = [...this.nodes.values()].map(node => node.snapshot());
        return {graph: this.graph, tick: this.tick, entity: this.entity, nodes, hitBreakpoint: this.hit};
    }

    private node(nodeId: string): BlueprintNodeTrace {
        let node = this.nodes.get(nodeId);
        if (node === undefined) this.nodes.set(nodeId, node = new BlueprintNodeTrace(nodeId));
        return node;
    }
}
