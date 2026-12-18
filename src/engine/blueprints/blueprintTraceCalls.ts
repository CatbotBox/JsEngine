import type {Entity} from "../core/entity";
import type {System} from "../core/system";
import type {World} from "../core/world";
import {BlueprintTrace} from "./blueprintTrace";
import type {BlueprintTraceGraph} from "./blueprintTraceGraph";

declare global {
    var JSENGINE_BLUEPRINT_TRACE: boolean | undefined;
}

export const BLUEPRINT_TRACE_CONSTANT = "JSENGINE_BLUEPRINT_TRACE";

export const BLUEPRINT_TRACE_DEFINE = "globalThis.JSENGINE_BLUEPRINT_TRACE";

export const TRACED_ROWS = {includeEntity: true} as const;

export const ENTITY_ONLY_ROWS = {} as const;

export interface TracedRow {
    readonly entity: Entity;
}

export function blueprintGraphTrace(system: System, graph: string, path: string): BlueprintTraceGraph | undefined {
    return system.world.resources.tryGet(BlueprintTrace)?.graphFor(system, graph, path);
}

type RowCallback<Row, Result> = (row: Row) => Result;

function tracedRow<Row, Result>(trace: BlueprintTraceGraph, callback: RowCallback<Row, Result>): RowCallback<Row & TracedRow, Result> {
    return row => {
        trace.beginRow(row.entity);
        const result = callback(row);
        trace.endRow();
        return result;
    };
}

export function tracedRows<Row, Result>(trace: BlueprintTraceGraph | undefined, callback: RowCallback<Row, Result>): RowCallback<Row & TracedRow, Result> {
    if (trace === undefined) return callback;
    let traced = trace.rowCallbacks.get(callback) as RowCallback<Row & TracedRow, Result> | undefined;
    if (traced === undefined) trace.rowCallbacks.set(callback, traced = tracedRow(trace, callback));
    return traced;
}

export function traceNode(trace: BlueprintTraceGraph | undefined, nodeId: string): void {
    trace?.ran(nodeId);
}

export function traceValue<Value>(trace: BlueprintTraceGraph | undefined, nodeId: string, pin: string, value: Value): Value {
    trace?.record(nodeId, pin, value);
    return value;
}

export function traceEnter(trace: BlueprintTraceGraph | undefined, nodeId: string): BlueprintTraceGraph | undefined {
    if (trace !== undefined) trace.current = nodeId;
    return trace;
}

export function tracePure<Value>(trace: BlueprintTraceGraph | undefined, nodeId: string, pin: string, value: Value, consumerId: string): Value {
    if (trace === undefined) return value;
    trace.record(nodeId, pin, value);
    trace.current = consumerId;
    return value;
}

export function enterTracedFunction(world: World, lastTrace: BlueprintTraceGraph | undefined, graph: string, path: string): BlueprintTraceGraph | undefined {
    if (lastTrace?.system?.world === world) {
        lastTrace.functionCalls.enter(lastTrace);
        return lastTrace;
    }
    return world.resources.tryGet(BlueprintTrace)?.enterFunction(graph, path);
}

export function leaveTracedFunction(trace: BlueprintTraceGraph | undefined): void {
    trace?.functionCalls.leave(trace);
}

export function returnFromTracedFunction<Value>(trace: BlueprintTraceGraph | undefined, value: Value): Value {
    trace?.functionCalls.leave(trace);
    return value;
}
