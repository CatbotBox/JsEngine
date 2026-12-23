import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorSystemNode} from "../editorProtocol";
import {averageMsText, directChildNames, enclosingGroupNames, NO_TIMING_TEXT, rerunLabelText, rerunTitleText, systemKindText, systemStateText, systemTreeRows, unorderedWarningText} from "./systemTree";

const RUNNING_STATE = {enabled: true, running: true, suspendedWhileEditing: false};
const NOTHING_COLLAPSED: ReadonlySet<string> = new Set();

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

function indexOf(name: string): number {
    return NODES.findIndex(candidate => candidate.name === name);
}

function namesOf(collapsed: ReadonlySet<string>): string[] {
    return systemTreeRows(NODES, collapsed).map(row => row.node.name);
}

describe("systemTreeRows", () => {
    test("lists every node in order with its index and whether it has children", () => {
        const rows = systemTreeRows(NODES, NOTHING_COLLAPSED);

        expect(rows.map(row => row.index)).toEqual(NODES.map((_, index) => index));
        expect(rows.filter(row => row.hasChildren).map(row => row.node.name))
            .toEqual(["TranslationSystemGroup", "PhysicsSystemGroup", "PhysicsStepGroup"]);
        expect(rows.some(row => row.collapsed)).toBe(false);
    });

    test("hides the descendants of a collapsed group and keeps the indices of the shown nodes", () => {
        const rows = systemTreeRows(NODES, new Set(["PhysicsSystemGroup"]));

        expect(rows.map(row => row.node.name)).toEqual([
            "InputSystem", "TranslationSystemGroup", "LocalToWorldSystem", "PhysicsSystemGroup", "EmptyGroup", "EntityCommandBufferSystem",
        ]);
        expect(rows.find(row => row.node.name === "PhysicsSystemGroup")?.collapsed).toBe(true);
        expect(rows.find(row => row.node.name === "EmptyGroup")?.index).toBe(indexOf("EmptyGroup"));
    });

    test("a collapsed nested group hides only its own children", () => {
        const shown = namesOf(new Set(["PhysicsStepGroup"]));

        expect(shown.includes("PhysicsStepSystem")).toBe(false);
        expect(shown.includes("TranslationAfterPhysicsSystem")).toBe(true);
    });

    test("a group without children is never collapsed", () => {
        const rows = systemTreeRows(NODES, new Set(["EmptyGroup"]));

        expect(rows.find(row => row.node.name === "EmptyGroup")?.collapsed).toBe(false);
        expect(rows.map(row => row.node.name)).toEqual(NODES.map(shown => shown.name));
    });

    test("a rerun node points at the group it updates again", () => {
        const rows = systemTreeRows(NODES, NOTHING_COLLAPSED);

        expect(rows.find(row => row.node.name === "TranslationAfterPhysicsSystem")?.rerunTargetIndex).toBe(indexOf("TranslationSystemGroup"));
        expect(rows.filter(row => "rerunTargetIndex" in row).length).toBe(1);
    });
});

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

describe("enclosingGroupNames", () => {
    test("names the groups around a node from the outermost in", () => {
        expect(enclosingGroupNames(NODES, "PhysicsStepSystem")).toEqual(["PhysicsSystemGroup", "PhysicsStepGroup"]);
        expect(enclosingGroupNames(NODES, "TranslationAfterPhysicsSystem")).toEqual(["PhysicsSystemGroup"]);
        expect(enclosingGroupNames(NODES, "InputSystem")).toEqual([]);
        expect(enclosingGroupNames(NODES, "MissingSystem")).toEqual([]);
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
        expect(rerunTitleText("TranslationSystemGroup")).toBe("Updates TranslationSystemGroup again (conditional)");
    });

    test("the warning names up to three systems without a stated order and counts the rest", () => {
        expect(unorderedWarningText(node("MoveSystem", 0))).toBeUndefined();
        expect(unorderedWarningText(node("MoveSystem", 0, {unorderedWith: ["A"]}))).toBe("No stated order with A");
        expect(unorderedWarningText(node("MoveSystem", 0, {unorderedWith: ["A", "B", "C"]}))).toBe("No stated order with A, B, C");
        expect(unorderedWarningText(node("MoveSystem", 0, {unorderedWith: ["A", "B", "C", "D", "E"]}))).toBe("No stated order with A, B, C and 2 more");
    });
});
