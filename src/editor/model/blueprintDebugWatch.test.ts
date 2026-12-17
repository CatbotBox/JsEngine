import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {BlueprintDebugSession} from "./blueprintDebugSession";
import {BlueprintDebugWatch} from "./blueprintDebugWatch";
import {FakeProjectWorldSession} from "./fakeProjectWorldSession";

const PROJECT_WORLD_BACKEND = "pixels";
const MOVER = {path: "blueprints/mover.blueprint.json", graph: "Mover"};
const SPAWNER = {path: "blueprints/spawner.blueprint.json", graph: "Spawner"};
const PLAYER = 1048577 as Entity;
const OTHER_PLAYER = 1048578 as Entity;
const NOTHING_SELECTED = undefined;
const NOTHING_SHOWN = undefined;

function watched() {
    const world = new FakeProjectWorldSession(PROJECT_WORLD_BACKEND);
    const watch = new BlueprintDebugWatch(new BlueprintDebugSession(world, () => undefined));
    return {world, watch};
}

describe("BlueprintDebugWatch (the shown graph watched with the breakpoints kept for this editor session)", () => {
    test("showing a graph watches it with its breakpoints, and showing another or nothing unwatches it", async () => {
        const {world, watch} = watched();
        await watch.toggleBreakpoints(MOVER.path, ["advance"]);
        await watch.show(MOVER);
        await watch.show(MOVER);
        await watch.show(SPAWNER);
        await watch.show(NOTHING_SHOWN);
        expect(world.requests).toEqual([
            {op: "setBlueprintDebug", graph: MOVER.graph, entity: null, breakpoints: ["advance"]},
            {op: "clearBlueprintDebug", graph: MOVER.graph},
            {op: "setBlueprintDebug", graph: SPAWNER.graph, entity: null, breakpoints: []},
            {op: "clearBlueprintDebug", graph: SPAWNER.graph},
        ]);
        expect([watch.watched, watch.hasBreakpoint(MOVER.path, "advance")]).toEqual([undefined, true]);
    });

    test("toggling adds every node when any lacks a breakpoint and removes them all otherwise, sent only for the shown graph", async () => {
        const {world, watch} = watched();
        await watch.show(MOVER);
        await watch.toggleBreakpoints(MOVER.path, ["advance"]);
        await watch.toggleBreakpoints(MOVER.path, ["advance", "record"]);
        expect(watch.breakpointsOf(MOVER.path)).toEqual(["advance", "record"]);
        await watch.toggleBreakpoints(MOVER.path, ["advance", "record"]);
        await watch.toggleBreakpoints(SPAWNER.path, ["spawn"]);
        await watch.toggleBreakpoints(MOVER.path, []);
        expect(world.requests.map(request => request.op === "setBlueprintDebug" ? request.breakpoints : request.op)).toEqual([[], ["advance"], ["advance", "record"], []]);
        expect([watch.breakpointsOf(MOVER.path), watch.hasBreakpoint(SPAWNER.path, "spawn")]).toEqual([[], true]);
    });

    test("with the selected entity as its target the shown graph follows a selection that has its component, and the first owner target goes back", async () => {
        const {world, watch} = watched();
        await watch.show(MOVER);
        await watch.followSelection(PLAYER);
        await watch.setTarget(MOVER.path, "selected");
        await watch.followSelection(PLAYER);
        await watch.followSelection(PLAYER);
        await watch.followSelection(NOTHING_SELECTED);
        await watch.followSelection(OTHER_PLAYER);
        await watch.setTarget(MOVER.path, "firstOwner");
        expect(world.requests.map(request => request.op === "setBlueprintDebug" ? request.entity : request.op)).toEqual([null, PLAYER, OTHER_PLAYER, null]);
        expect([watch.targetOf(MOVER.path), watch.targetOf(SPAWNER.path)]).toEqual(["firstOwner", "firstOwner"]);
    });

    test("clearing unwatches the shown graph and forgets breakpoints and targets", async () => {
        const {world, watch} = watched();
        await watch.setTarget(MOVER.path, "selected");
        await watch.toggleBreakpoints(MOVER.path, ["advance"]);
        await watch.show(MOVER);
        await watch.clear();
        expect(world.requests.at(-1)).toEqual({op: "clearBlueprintDebug", graph: MOVER.graph});
        expect([watch.watched, watch.breakpointsOf(MOVER.path), watch.targetOf(MOVER.path)]).toEqual([undefined, [], "firstOwner"]);
    });
});
