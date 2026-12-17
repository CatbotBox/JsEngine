import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {LocalScale} from "../../engine/translation";
import type {EditorBlueprintNodeTrace, EditorBlueprintTraceEvent, EditorEvent} from "../../editor/editorProtocol";
import {ask, disposeEditorWorlds, editorWorld, FRAME_INTERVAL_MS, SETTLE_FRAMES, sleep, waitUntil} from "../../editor/world/service/editorServiceTestHarness";
import type {Harnessed} from "../../editor/world/service/editorServiceTestHarness";
import {Starter, StarterStarted, StarterSystem} from "./fixtures/generated/begin";
import {Counter, CounterSystem} from "./fixtures/generated/flow";

const COUNTER_GRAPH = "Counter";
const STARTER_GRAPH = "Starter";
const STARTER_PATH = "src/toolchain/blueprints/fixtures/begin.blueprint.json";
const UNDER_LIMIT = 0;
const OVER_LIMIT = 10;
const LIMIT = 3;
const ONE_FRAME = 1;
const SETTLE = 3;
const NO_BREAKPOINTS: readonly string[] = [];

interface CounterWorld {
    readonly harnessed: Harnessed;
    readonly under: Entity;
    readonly over: Entity;
}

let tracedBefore: boolean | undefined;

beforeEach(() => {
    tracedBefore = globalThis.JSENGINE_BLUEPRINT_TRACE;
    globalThis.JSENGINE_BLUEPRINT_TRACE = true;
});

afterEach(() => {
    disposeEditorWorlds();
    globalThis.JSENGINE_BLUEPRINT_TRACE = tracedBefore;
});

function counter(count: number): Counter {
    const created = new Counter();
    created.count = count;
    created.limit = LIMIT;
    return created;
}

function counterWorld(): CounterWorld {
    const handles: Entity[] = [];
    const harnessed = editorWorld(world => {
        world.getOrCreateSystem(CounterSystem);
        handles.push(world.entityManager.createEntity("under", [counter(UNDER_LIMIT)]));
        handles.push(world.entityManager.createEntity("over", [counter(OVER_LIMIT)]));
    }, {drivenFrames: false, gameplaySystems: [CounterSystem], register: registry => registry.registerComponentClasses([Counter])});
    return {harnessed, under: handles[0], over: handles[1]};
}

function runFrames(harnessed: Harnessed, frames: number): void {
    for (let frame = 0; frame < frames; frame++) harnessed.frameAfter(harnessed.world.loopTiming.tickDeltaMs);
}

function traces(harnessed: Harnessed): EditorBlueprintTraceEvent[] {
    return harnessed.events.filter((event): event is EditorBlueprintTraceEvent => event.kind === "blueprintTrace");
}

function modes(harnessed: Harnessed): string[] {
    return harnessed.events.filter((event): event is Extract<EditorEvent, {kind: "modeChanged"}> => event.kind === "modeChanged").map(event => event.mode);
}

async function nextTrace(harnessed: Harnessed, seen: number): Promise<EditorBlueprintTraceEvent> {
    expect(await waitUntil(() => traces(harnessed).length > seen)).toBe(true);
    return traces(harnessed)[seen];
}

function nodesById(event: EditorBlueprintTraceEvent): Record<string, EditorBlueprintNodeTrace> {
    return Object.fromEntries(event.nodes.map(node => [node.id, node]));
}

function countOf(world: CounterWorld, entity: Entity): number {
    return world.harnessed.world.entityManager.getComponent<Counter>(entity, Counter)!.count;
}

describe("blueprint debugging in the editor", () => {
    test("a watched graph reports the nodes that ran and the values they passed on for its debug entity only", async () => {
        const counters = counterWorld();
        const {harnessed} = counters;
        expect(await ask(harnessed, {op: "setBlueprintDebug", graph: COUNTER_GRAPH, entity: counters.over, breakpoints: NO_BREAKPOINTS})).toEqual({graphs: [COUNTER_GRAPH]});
        await ask(harnessed, {op: "setMode", mode: "play"});
        runFrames(harnessed, ONE_FRAME);
        const trace = await nextTrace(harnessed, 0);
        const {gameplayTicks} = await ask(harnessed, {op: "getTickStats"});
        expect([trace.graph, trace.entity, trace.tick, trace.hitBreakpoint]).toEqual([COUNTER_GRAPH, counters.over, gameplayTicks, undefined]);
        const nodes = nodesById(trace);
        expect(["tick", "steps", "first", "whenOver", "overLog", "unlessOver"].map(id => nodes[id]?.runs)).toEqual([1, 1, 1, 1, 1, 1]);
        expect([nodes.store, nodes.underLog, nodes.increment]).toEqual([undefined, undefined, undefined]);
        expect([nodes.count.values, nodes.limit.values, nodes.over.values]).toEqual([{value: OVER_LIMIT}, {value: LIMIT}, {result: true}]);

        await ask(harnessed, {op: "setMode", mode: "edit"});
        runFrames(harnessed, ONE_FRAME);
        const stopped = await nextTrace(harnessed, 1);
        expect([stopped.entity, stopped.nodes]).toEqual([null, []]);

        expect(await ask(harnessed, {op: "clearBlueprintDebug", graph: COUNTER_GRAPH})).toEqual({graphs: []});
        await ask(harnessed, {op: "setMode", mode: "play"});
        runFrames(harnessed, SETTLE);
        await sleep(FRAME_INTERVAL_MS * SETTLE_FRAMES);
        expect(traces(harnessed).length).toBe(2);
    });

    test("a breakpoint pauses play after the tick that ran it, and Step runs one more tick without breaking", async () => {
        const counters = counterWorld();
        const {harnessed} = counters;
        await ask(harnessed, {op: "setBlueprintDebug", graph: COUNTER_GRAPH, entity: null, breakpoints: ["store"]});
        await ask(harnessed, {op: "setMode", mode: "play"});
        runFrames(harnessed, ONE_FRAME);
        const hit = await nextTrace(harnessed, 0);
        expect([hit.entity, hit.hitBreakpoint, nodesById(hit).store.runs]).toEqual([counters.under, "store", 1]);
        expect(await waitUntil(() => modes(harnessed).includes("paused"))).toBe(true);
        expect([countOf(counters, counters.under), countOf(counters, counters.over)]).toEqual([UNDER_LIMIT + 1, OVER_LIMIT]);

        runFrames(harnessed, SETTLE);
        expect(countOf(counters, counters.under)).toBe(UNDER_LIMIT + 1);

        expect((await ask(harnessed, {op: "step"})).mode).toBe("paused");
        runFrames(harnessed, ONE_FRAME);
        const stepped = await nextTrace(harnessed, 1);
        expect([stepped.tick, stepped.hitBreakpoint, nodesById(stepped).store.runs]).toEqual([hit.tick + 1, undefined, 1]);
        expect(countOf(counters, counters.under)).toBe(UNDER_LIMIT + 2);
    });

    test("a node that throws is named on the console error its graph's system failure sends", async () => {
        const starters: Starter[] = [];
        const harnessed = editorWorld(world => {
            world.getOrCreateSystem(StarterSystem);
            starters.push(new Starter());
            world.entityManager.createEntity("starter", [new LocalScale(1, 1, 1), starters[0]]);
        }, {debugWorld: true, drivenFrames: false, gameplaySystems: [StarterSystem], register: registry => registry.registerComponentClasses([Starter, StarterStarted])});
        await ask(harnessed, {op: "setMode", mode: "play"});
        Object.assign(starters[0], {startScale: undefined});
        runFrames(harnessed, ONE_FRAME);
        const failed = () => harnessed.events.find(event => event.kind === "console" && event.level === "error");
        expect(await waitUntil(() => failed() !== undefined)).toBe(true);
        const failure = failed() as Extract<EditorEvent, {kind: "console"}>;
        expect(failure.blueprint).toEqual({graph: STARTER_GRAPH, path: STARTER_PATH, nodeId: "grow"});
    });
});
