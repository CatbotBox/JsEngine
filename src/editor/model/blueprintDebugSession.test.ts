import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorBlueprintTraceEvent} from "../editorProtocol";
import {BlueprintDebugSession} from "./blueprintDebugSession";
import {FakeProjectWorldSession} from "./fakeProjectWorldSession";

const GRAPH = "Mover";
const OTHER_GRAPH = "Spawner";
const PROJECT_WORLD_BACKEND = "pixels";
const PLAYER = 1048577 as Entity;
const RELOADED_PLAYER = 2097153 as Entity;
const TICK = 7;
const NO_REMAP: ReadonlyMap<Entity, Entity> = new Map();

interface Debugged {
    readonly world: FakeProjectWorldSession;
    readonly session: BlueprintDebugSession;
    readonly reports: string[];
}

function debugged(): Debugged {
    const world = new FakeProjectWorldSession(PROJECT_WORLD_BACKEND);
    const reports: string[] = [];
    return {world, reports, session: new BlueprintDebugSession(world, (level, text) => reports.push(`${level}: ${text}`))};
}

function trace(graph: string, hitBreakpoint?: string): EditorBlueprintTraceEvent {
    const event: EditorBlueprintTraceEvent = {kind: "blueprintTrace", graph, tick: TICK, entity: PLAYER, nodes: [
        {id: "move", runs: 1, values: {}},
        {id: "speed", runs: 0, values: {value: 2}},
    ]};
    return hitBreakpoint === undefined ? event : {...event, hitBreakpoint};
}

describe("BlueprintDebugSession (what the editor asks the world to trace, and the latest trace per graph)", () => {
    test("watching, the debug entity and breakpoints are sent as the graph's whole debug state, and unwatching clears it", async () => {
        const {world, session} = debugged();
        await session.watch(GRAPH);
        await session.toggleBreakpoint(GRAPH, "move");
        await session.setDebugEntity(GRAPH, PLAYER);
        await session.toggleBreakpoint(GRAPH, "move");
        expect([session.debugEntityOf(GRAPH), session.hasBreakpoint(GRAPH, "move"), session.watchedGraphs]).toEqual([PLAYER, false, [GRAPH]]);
        await session.unwatch(GRAPH);
        await session.unwatch(GRAPH);
        expect(world.requests).toEqual([
            {op: "setBlueprintDebug", graph: GRAPH, entity: null, breakpoints: []},
            {op: "setBlueprintDebug", graph: GRAPH, entity: null, breakpoints: ["move"]},
            {op: "setBlueprintDebug", graph: GRAPH, entity: PLAYER, breakpoints: ["move"]},
            {op: "setBlueprintDebug", graph: GRAPH, entity: PLAYER, breakpoints: []},
            {op: "clearBlueprintDebug", graph: GRAPH},
        ]);
        expect(session.watchedGraphs).toEqual([]);
    });

    test("the latest trace of a watched graph answers which nodes ran and what they passed on, and others are ignored", async () => {
        const {session} = debugged();
        let changes = 0;
        session.onChange(() => changes++);
        await session.watch(GRAPH);
        session.receive(trace(GRAPH));
        session.receive(trace(OTHER_GRAPH));
        expect([session.ranThisTick(GRAPH, "move"), session.ranThisTick(GRAPH, "speed"), session.ranThisTick(GRAPH, "missing")]).toEqual([true, false, false]);
        expect([session.valuesOf(GRAPH, "speed"), session.valuesOf(GRAPH, "missing"), session.traceOf(OTHER_GRAPH)]).toEqual([{value: 2}, undefined, undefined]);
        expect(changes).toBe(2);
    });

    test("a breakpoint hit lasts until play resumes or a later tick of its graph runs without one", async () => {
        const {session} = debugged();
        await session.setBreakpoints(GRAPH, ["move"]);
        session.receive(trace(GRAPH, "move"));
        expect(session.hitBreakpoint).toEqual({graph: GRAPH, nodeId: "move"});
        session.receive({kind: "modeChanged", mode: "paused", gameplayTicks: TICK});
        expect(session.hitBreakpoint).toEqual({graph: GRAPH, nodeId: "move"});
        session.receive(trace(GRAPH));
        expect(session.hitBreakpoint).toBeUndefined();
        session.receive(trace(GRAPH, "move"));
        session.receive({kind: "modeChanged", mode: "play", gameplayTicks: TICK});
        expect(session.hitBreakpoint).toBeUndefined();
    });

    test("a reloaded world gets every watched graph again with its debug entity remapped, a restarted one with the first owner, and traces of the old world are dropped", async () => {
        const {world, session} = debugged();
        await session.setDebugEntity(GRAPH, PLAYER);
        await session.setBreakpoints(OTHER_GRAPH, ["spawn"]);
        session.receive(trace(GRAPH));
        world.requests.length = 0;
        session.worldChanged("reloaded", new Map([[PLAYER, RELOADED_PLAYER]]));
        expect(session.traceOf(GRAPH)).toBeUndefined();
        await session.watch(GRAPH);
        expect(world.requests.slice(0, 2)).toEqual([
            {op: "setBlueprintDebug", graph: GRAPH, entity: RELOADED_PLAYER, breakpoints: []},
            {op: "setBlueprintDebug", graph: OTHER_GRAPH, entity: null, breakpoints: ["spawn"]},
        ]);
        world.requests.length = 0;
        session.worldChanged("stopped", NO_REMAP);
        session.worldChanged("started", NO_REMAP);
        await session.watch(OTHER_GRAPH);
        expect(world.requests.slice(0, 1)).toEqual([{op: "setBlueprintDebug", graph: GRAPH, entity: null, breakpoints: []}]);
    });

    test("nothing is sent while the world is not running, and a failed request is reported", async () => {
        const {world, session, reports} = debugged();
        world.running = false;
        await session.toggleBreakpoint(GRAPH, "move");
        expect([world.requests, session.hasBreakpoint(GRAPH, "move")]).toEqual([[], true]);
        world.running = true;
        world.failing = true;
        await session.watch(GRAPH);
        expect(reports).toEqual(["error: setBlueprintDebug failed"]);
    });
});
