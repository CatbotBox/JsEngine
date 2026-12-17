import {makeEntityHandle} from "../core/entity";
import {describe, expect, test} from "../testing/harness";
import {BLUEPRINT_TRACE_CONSTANT, BLUEPRINT_TRACE_DEFINE, tracedRows, traceNode, traceValue} from "./blueprintTraceCalls";
import {BlueprintTraceGraph} from "./blueprintTraceGraph";
import {plainTraceValue} from "./blueprintTraceValues";

const GRAPH = "Mover";
const FIRST_GENERATION = 1;
const FIRST = makeEntityHandle(1, FIRST_GENERATION);
const SECOND = makeEntityHandle(2, FIRST_GENERATION);
const TICK = 7;
const NEXT_TICK = 8;
const NO_BREAKPOINTS: readonly string[] = [];

interface Row {
    readonly entity: typeof FIRST;
    readonly speed: number;
}

function runRows(trace: BlueprintTraceGraph, rows: readonly Row[]): void {
    const run = tracedRows(trace, (row: Row) => {
        traceNode(trace, "move");
        traceValue(trace, "speed", "value", row.speed);
    });
    for (const row of rows) run(row);
}

describe("BlueprintTraceGraph", () => {
    test("records runs and values only for the first row of a tick when no debug entity is set", () => {
        const trace = new BlueprintTraceGraph(GRAPH);
        trace.watch(null, NO_BREAKPOINTS);
        trace.beginTick(TICK, "armed");
        runRows(trace, [{entity: FIRST, speed: 2}, {entity: SECOND, speed: 3}]);
        expect(trace.snapshot()).toEqual({graph: GRAPH, tick: TICK, entity: FIRST, hitBreakpoint: undefined, nodes: [
            {id: "move", runs: 1, values: {}},
            {id: "speed", runs: 0, values: {value: 2}},
        ]});
    });

    test("records only the debug entity's row when one is set", () => {
        const trace = new BlueprintTraceGraph(GRAPH);
        trace.watch(SECOND, NO_BREAKPOINTS);
        trace.beginTick(TICK, "armed");
        runRows(trace, [{entity: FIRST, speed: 2}, {entity: SECOND, speed: 3}]);
        expect(trace.snapshot().entity).toBe(SECOND);
        expect(trace.snapshot().nodes.find(node => node.id === "speed")?.values).toEqual({value: 3});
    });

    test("records nothing while unwatched but still names the node that ran last", () => {
        const trace = new BlueprintTraceGraph(GRAPH);
        trace.beginTick(TICK, "armed");
        trace.beginRow(FIRST);
        traceNode(trace, "move");
        expect(trace.current).toBe("move");
        expect(trace.snapshot().nodes).toEqual([]);
        trace.endRow();
        expect(trace.current).toBeUndefined();
    });

    test("a breakpoint hits only when armed, and a new tick clears the hit and the runs", () => {
        const trace = new BlueprintTraceGraph(GRAPH);
        trace.watch(null, ["move"]);
        trace.beginTick(TICK, "ignored");
        runRows(trace, [{entity: FIRST, speed: 2}]);
        expect(trace.hitBreakpoint).toBeUndefined();
        trace.beginTick(NEXT_TICK, "armed");
        expect(trace.snapshot().nodes).toEqual([]);
        runRows(trace, [{entity: FIRST, speed: 2}]);
        expect(trace.hitBreakpoint).toBe("move");
        trace.beginTick(NEXT_TICK, "armed");
        expect(trace.hitBreakpoint).toBeUndefined();
    });

    test("traced rows keep one wrapper per callback and pass the callback through without a trace", () => {
        const trace = new BlueprintTraceGraph(GRAPH);
        const callback = (row: Row): number => row.speed;
        expect(tracedRows(undefined, callback)).toBe(callback);
        expect(tracedRows(trace, callback)).toBe(tracedRows(trace, callback));
        expect(tracedRows(trace, callback)({entity: FIRST, speed: 4})).toBe(4);
    });
});

describe("the trace build constant", () => {
    test("is defined through globalThis, so unbundled code reads it as unset instead of failing", () => {
        expect(BLUEPRINT_TRACE_DEFINE).toBe(`globalThis.${BLUEPRINT_TRACE_CONSTANT}`);
    });
});

describe("plainTraceValue", () => {
    test("keeps plain values, copies number lists and names other objects", () => {
        expect(plainTraceValue(1.5)).toBe(1.5);
        expect(plainTraceValue("text")).toBe("text");
        expect(plainTraceValue(undefined)).toBe(null);
        expect(plainTraceValue(new Float32Array([1, 2]))).toEqual([1, 2]);
        expect(plainTraceValue({sourcePath: "art/ship.png"})).toBe("art/ship.png");
        expect(plainTraceValue(new Map())).toBe("Map");
    });
});
