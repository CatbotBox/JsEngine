import {describe, expect, test} from "../../../engine/testing/harness";
import {UndoStack} from "../undoStack";
import type {BlueprintState} from "./blueprintGraphJson";
import {BlueprintStateCommand, detachedUndoContext} from "./blueprintStateCommand";
import type {BlueprintStateTarget} from "./blueprintStateCommand";

const KEY = "drag";

class RecordingTarget implements BlueprintStateTarget {
    public shown: BlueprintState = {step: 0};

    public restore(state: BlueprintState): void {
        this.shown = state;
    }
}

describe("blueprint state undo commands", () => {
    test("steps pushed under one coalescing key merge into one entry from the first state to the last", async () => {
        const target = new RecordingTarget(), stack = new UndoStack(detachedUndoContext());
        for (const step of [1, 2, 3]) stack.push(new BlueprintStateCommand("Move", target, {step: step - 1}, {step}), KEY);
        stack.closeCoalescing(KEY);
        expect(stack.depth).toBe(1);
        await stack.undo();
        expect(target.shown).toEqual({step: 0});
        await stack.redo();
        expect(target.shown).toEqual({step: 3});
    });

    test("commands for different graphs never merge", () => {
        const first = new BlueprintStateCommand("Edit", new RecordingTarget(), {}, {a: 1});
        expect(first.mergedWith(new BlueprintStateCommand("Edit", new RecordingTarget(), {a: 1}, {a: 2}))).toBeUndefined();
    });

    test("a blueprint's undo context refuses world requests and project file operations", async () => {
        const context = detachedUndoContext();
        expect(() => context.files.read("x")).toThrow("never the world or project files");
        expect(() => context.client.request({op: "listEntities"} as never)).toThrow("never the world or project files");
    });
});
