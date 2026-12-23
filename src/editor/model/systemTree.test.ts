import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorSystemNode} from "../editorProtocol";
import {averageMsText, directChildNames, NO_TIMING_TEXT, rerunLabelText, systemKindText, systemStateText, unorderedWarningText} from "./systemTree";

const RUNNING_STATE = {enabled: true, running: true, suspendedWhileEditing: false};

function node(name: string, depth: number, extra: Partial<EditorSystemNode> = {}): EditorSystemNode {
    return {name, depth, isGroup: false, ...RUNNING_STATE, ...extra};
}

const NODES: readonly EditorSystemNode[] = [
    node("InputSystem", 0),
    node("TranslationSystemGroup", 0, {isGroup: true}),
    node("LocalToWorldSystem", 1),
    node("PhysicsSystemGroup", 0, {isGroup: true}),
    node("PhysicsStepGroup", 1, {isGroup: true}),
    node("PhysicsStepSystem", 2),
    node("TranslationAfterPhysicsSystem", 1, {rerunOf: "TranslationSystemGroup"}),
    node("EmptyGroup", 0, {isGroup: true}),
    node("EntityCommandBufferSystem", 0),
];

describe("systemStateText", () => {
    test("disabled wins, then paused while editing, then running or idle", () => {
        expect(systemStateText(RUNNING_STATE)).toBe("running");
        expect(systemStateText({...RUNNING_STATE, running: false})).toBe("idle");
        expect(systemStateText({...RUNNING_STATE, running: false, suspendedWhileEditing: true})).toBe("paused while editing");
        expect(systemStateText({...RUNNING_STATE, enabled: false, suspendedWhileEditing: true})).toBe("disabled");
    });
});

describe("averageMsText", () => {
    test("shows milliseconds with fixed precision, or a dash without timing", () => {
        expect(averageMsText(0.1234)).toBe("0.12 ms");
        expect(averageMsText(0)).toBe("0.00 ms");
        expect(averageMsText(undefined)).toBe(NO_TIMING_TEXT);
    });
});

describe("directChildNames", () => {
    test("lists only the children one level below a group", () => {
        expect(directChildNames(NODES, "PhysicsSystemGroup")).toEqual(["PhysicsStepGroup", "TranslationAfterPhysicsSystem"]);
        expect(directChildNames(NODES, "EmptyGroup")).toEqual([]);
        expect(directChildNames(NODES, "MissingGroup")).toEqual([]);
    });
});

describe("system kind and rerun texts", () => {
    test("a rerun names its group, otherwise a group or a system", () => {
        expect(systemKindText({isGroup: true})).toBe("Group");
        expect(systemKindText({isGroup: false})).toBe("System");
        expect(systemKindText({isGroup: false, rerunOf: "TranslationSystemGroup"})).toBe("Rerun of TranslationSystemGroup");
        expect(rerunLabelText("TranslationSystemGroup")).toBe("↻ TranslationSystemGroup");
    });

    test("the warning names up to three systems without a stated order and counts the rest", () => {
        expect(unorderedWarningText(node("MoveSystem", 0))).toBeUndefined();
        expect(unorderedWarningText(node("MoveSystem", 0, {unorderedWith: ["A"]}))).toBe("No stated order with A");
        expect(unorderedWarningText(node("MoveSystem", 0, {unorderedWith: ["A", "B", "C"]}))).toBe("No stated order with A, B, C");
        expect(unorderedWarningText(node("MoveSystem", 0, {unorderedWith: ["A", "B", "C", "D", "E"]}))).toBe("No stated order with A, B, C and 2 more");
    });
});
