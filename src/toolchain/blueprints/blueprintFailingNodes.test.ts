import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {BlueprintTrace} from "../../engine/blueprints";
import {World} from "../../engine/core";
import {consoleOverride} from "../../engine/debugging";
import {originalConsole} from "../../engine/debugging/originalConsole";
import type {Component, System, SystemCtor} from "../../engine/core";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {Scorer, ScorerSystem} from "./fixtures/generated/functions";
import {Caller, CallerSystem} from "./fixtures/generated/scripts";

const ANNOUNCED = "scored";
const NO_POINTS = 0;
const MESSAGE_ARGUMENT = 0;

let tracedBefore: boolean | undefined;

beforeEach(() => {
    tracedBefore = globalThis.JSENGINE_BLUEPRINT_TRACE;
    globalThis.JSENGINE_BLUEPRINT_TRACE = true;
});

afterEach(() => {
    globalThis.JSENGINE_BLUEPRINT_TRACE = tracedBefore;
});

function failingNode(systemClass: SystemCtor<System>, owner: Component): [string | undefined, string | undefined] {
    const world = new World({platform: new MemoryPlatform()});
    const traces = world.resources.insert(new BlueprintTrace());
    const system = world.getOrCreateSystem(systemClass);
    world.entityManager.createEntity("owner", [owner]);
    expect(() => system.update()).toThrow();
    const failing = traces.takeFailingGraph(system);
    return [failing?.graph, failing?.current];
}

function scorerFailingOn(access: "get" | "set"): Scorer {
    const scorer = new Scorer();
    let total = NO_POINTS;
    const fail = (): never => {
        throw new Error(`total ${access} failed`);
    };
    Object.defineProperty(scorer, "total", access === "get"
        ? {get: fail, set: (value: number) => total = value}
        : {get: () => total, set: fail});
    return scorer;
}

describe("a failing graph system names the node that threw", () => {
    test("an exec node inside a graph function called by a Call Function node", () => {
        expect(failingNode(ScorerSystem, scorerFailingOn("set"))).toEqual(["Scorer", "store"]);
    });

    test("a pure node inside a graph function called by a Call Function node", () => {
        expect(failingNode(ScorerSystem, scorerFailingOn("get"))).toEqual(["Scorer", "current"]);
    });

    test("a script call node whose hand-written callee throws", () => {
        const failingAnnouncement: Console = Object.create(originalConsole);
        failingAnnouncement.log = (...args: unknown[]) => {
            if (args[MESSAGE_ARGUMENT] === ANNOUNCED) throw new Error("announce failed");
        };
        consoleOverride.addConsoleEventListener(failingAnnouncement);
        try {
            expect(failingNode(CallerSystem, new Caller())).toEqual(["Caller", "say"]);
        } finally {
            consoleOverride.removeConsoleEventListener(failingAnnouncement);
        }
    });
});
