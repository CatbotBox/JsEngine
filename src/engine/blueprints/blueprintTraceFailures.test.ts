import {System, World} from "../core";
import {makeEntityHandle} from "../core/entity";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {BlueprintTrace} from "./blueprintTrace";
import {enterTracedFunction, leaveTracedFunction, returnFromTracedFunction, traceEnter, traceNode, tracePure} from "./blueprintTraceCalls";
import {BlueprintTraceGraph} from "./blueprintTraceGraph";

const MOVER = "Mover";
const MOVER_PATH = "blueprints/mover.blueprint.json";
const SCORER = "Scorer";
const SCORER_PATH = "blueprints/scorer.blueprint.json";
const ROW_ENTITY = makeEntityHandle(1, 1);
const PURE_VALUE = 4;
const NO_LAST_TRACE = undefined;

class GraphSystem extends System {
    public onUpdate(): void {
    }
}

class HandWrittenSystem extends System {
    public onUpdate(): void {
    }
}

interface TracedWorld {
    readonly world: World;
    readonly traces: BlueprintTrace;
    readonly graphSystem: GraphSystem;
    readonly handWritten: HandWrittenSystem;
}

function tracedWorld(): TracedWorld {
    const world = new World({platform: new MemoryPlatform()});
    const traces = world.resources.insert(new BlueprintTrace());
    return {world, traces, graphSystem: world.getOrCreateSystem(GraphSystem), handWritten: world.getOrCreateSystem(HandWrittenSystem)};
}

function throwing(): number {
    throw new Error("pure node failed");
}

describe("blueprint failure attribution", () => {
    test("a pure node evaluated inline is current while it computes and hands current back to its consumer", () => {
        const trace = new BlueprintTraceGraph(MOVER);
        traceNode(trace, "move");
        expect(tracePure(traceEnter(trace, "split"), "split", "x", PURE_VALUE, "move")).toBe(PURE_VALUE);
        expect(trace.current).toBe("move");
        expect(() => tracePure(traceEnter(trace, "split"), "split", "x", throwing(), "move")).toThrow("pure node failed");
        expect(trace.current).toBe("split");
        expect([traceEnter(undefined, "split"), tracePure(undefined, "split", "x", PURE_VALUE, "move")]).toEqual([undefined, PURE_VALUE]);
    });

    test("a graph function called from hand-written code is the failing graph, named at the node that threw", () => {
        const {world, traces, handWritten} = tracedWorld();
        const scorer = enterTracedFunction(world, NO_LAST_TRACE, SCORER, SCORER_PATH);
        traceNode(scorer, "store");
        const failing = traces.takeFailingGraph(handWritten);
        expect([failing?.graph, failing?.path, failing?.current]).toEqual([SCORER, SCORER_PATH, "store"]);
        expect(traces.takeFailingGraph(handWritten)).toBeUndefined();
    });

    test("a graph function that returned is not blamed, and returning restores the node of the graph row that called it", () => {
        const {world, traces, graphSystem, handWritten} = tracedWorld();
        const row = traces.graphFor(graphSystem, SCORER, SCORER_PATH);
        traceNode(row, "score");
        const called = enterTracedFunction(world, NO_LAST_TRACE, SCORER, SCORER_PATH);
        traceNode(called, "store");
        expect(returnFromTracedFunction(called, PURE_VALUE)).toBe(PURE_VALUE);
        expect(traces.takeFailingGraph(handWritten)).toBeUndefined();
        expect(traces.takeFailingGraph(graphSystem)?.current).toBe("score");
    });

    test("the innermost unfinished function is blamed, and leaving it hands blame back to its caller", () => {
        const {world, traces, handWritten} = tracedWorld();
        traceNode(enterTracedFunction(world, NO_LAST_TRACE, SCORER, SCORER_PATH), "bonus");
        const inner = enterTracedFunction(world, NO_LAST_TRACE, MOVER, MOVER_PATH);
        traceNode(inner, "move");
        expect(traces.takeFailingGraph(handWritten)?.graph).toBe(MOVER);
        traceNode(enterTracedFunction(world, NO_LAST_TRACE, SCORER, SCORER_PATH), "bonus");
        traceNode(enterTracedFunction(world, NO_LAST_TRACE, MOVER, MOVER_PATH), "move");
        leaveTracedFunction(inner);
        expect(traces.takeFailingGraph(handWritten)?.current).toBe("bonus");
    });

    test("a graph system's next update forgets functions whose errors hand-written code caught, and a node from an ended row is not blamed", () => {
        const {world, traces, graphSystem, handWritten} = tracedWorld();
        traceNode(enterTracedFunction(world, NO_LAST_TRACE, SCORER, SCORER_PATH), "store");
        const row = traces.graphFor(graphSystem, MOVER, MOVER_PATH);
        expect(traces.takeFailingGraph(handWritten)).toBeUndefined();
        row.beginRow(ROW_ENTITY);
        traceNode(row, "move");
        row.endRow();
        expect(traces.takeFailingGraph(graphSystem)?.current).toBeUndefined();
    });

    test("a graph function reuses the graph its system last traced in the same world, and looks the graph up again in another world or once tracing stops", () => {
        const first = tracedWorld();
        const second = tracedWorld();
        const traced = first.traces.graphFor(first.graphSystem, SCORER, SCORER_PATH);
        expect(enterTracedFunction(first.world, traced, SCORER, SCORER_PATH)).toBe(traced);
        expect(enterTracedFunction(second.world, traced, SCORER, SCORER_PATH)).toBe(second.traces.graphNamed(SCORER));
        first.traces.forgetSystems();
        first.world.resources.remove(BlueprintTrace);
        expect(enterTracedFunction(first.world, traced, SCORER, SCORER_PATH)).toBeUndefined();
    });

    test("without a trace resource the function helpers do nothing and pass the returned value through", () => {
        const world = new World({platform: new MemoryPlatform()});
        const untraced = enterTracedFunction(world, NO_LAST_TRACE, SCORER, SCORER_PATH);
        leaveTracedFunction(untraced);
        expect([untraced, returnFromTracedFunction(untraced, PURE_VALUE)]).toEqual([undefined, PURE_VALUE]);
    });
});
