import {describe, expect, test} from "../../../engine/testing/harness";
import {UndoStack} from "../undoStack";
import {EVENT_GRAPH} from "./blueprintShownGraph";
import type {BlueprintGraphName, BlueprintSnapshot} from "./blueprintShownGraph";
import {BlueprintStateCommand, detachedUndoContext} from "./blueprintStateCommand";
import type {BlueprintStateTarget} from "./blueprintStateCommand";

const KEY = "drag";

const FUNCTION_GRAPH = "addPoints";

function snapshot(step: number, graph: BlueprintGraphName = EVENT_GRAPH): BlueprintSnapshot {
    return {state: {step}, graph};
}

class RecordingTarget implements BlueprintStateTarget {
    public shown: BlueprintSnapshot = snapshot(0);

    public restore(shown: BlueprintSnapshot): void {
        this.shown = shown;
    }
}

describe("blueprint state undo commands", () => {
    test("steps pushed under one coalescing key merge into one entry from the first state to the last", async () => {
        const target = new RecordingTarget(), stack = new UndoStack(detachedUndoContext());
        for (const step of [1, 2, 3]) stack.push(new BlueprintStateCommand("Move", target, snapshot(step - 1), snapshot(step)), KEY);
        stack.closeCoalescing(KEY);
        expect(stack.depth).toBe(1);
        await stack.undo();
        expect(target.shown).toEqual(snapshot(0));
        await stack.redo();
        expect(target.shown).toEqual(snapshot(3));
    });

    test("undo shows the graph shown before the edit and redo the graph shown after it", async () => {
        const target = new RecordingTarget(), stack = new UndoStack(detachedUndoContext());
        stack.push(new BlueprintStateCommand("Add Function", target, snapshot(0), snapshot(1, FUNCTION_GRAPH)));
        await stack.undo();
        expect(target.shown).toEqual(snapshot(0));
        await stack.redo();
        expect(target.shown).toEqual(snapshot(1, FUNCTION_GRAPH));
    });

    test("commands for different blueprints never merge", () => {
        const first = new BlueprintStateCommand("Edit", new RecordingTarget(), snapshot(0), snapshot(1));
        expect(first.mergedWith(new BlueprintStateCommand("Edit", new RecordingTarget(), snapshot(1), snapshot(2)))).toBeUndefined();
    });

    test("a blueprint's undo context refuses world requests and project file operations", async () => {
        const context = detachedUndoContext();
        expect(() => context.files.read("x")).toThrow("never the world or project files");
        expect(() => context.client.request({op: "listEntities"} as never)).toThrow("never the world or project files");
    });
});
