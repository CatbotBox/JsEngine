import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorSystemDetails, EditorSystemNode} from "../editorProtocol";
import {
    NOTHING_RECORDED_TEXT, ORDER_NOT_CHECKED_TEXT, queriesNoteOf, systemInspectorKey, systemInspectorSummary, systemQueryLines, systemQueryTitle, unorderedSystemLines,
} from "./systemInspectorSummary";

const RUNNING_STATE = {enabled: true, running: true, suspendedWhileEditing: false};
const NO_NAMES: readonly string[] = [];
const MOVE: EditorSystemDetails = {
    name: "MoveSystem", isGroup: false, ...RUNNING_STATE, groupPath: ["TranslationSystemGroup"], updateAfter: ["InputSystem"], updateBefore: NO_NAMES, updateLast: false,
    averageMs: 0.125, accessRecorded: true, orderChecked: true, unordered: [],
    queries: [{required: ["Velocity"], excluded: ["Frozen"], streams: [{write: ["LocalPosition"], read: ["Velocity"], optional: ["Drag"]}]}],
};
const TREE: readonly EditorSystemNode[] = [
    {name: "TranslationSystemGroup", depth: 0, isGroup: true, ...RUNNING_STATE},
    {name: "MoveSystem", depth: 1, isGroup: false, ...RUNNING_STATE},
    {name: "InnerGroup", depth: 1, isGroup: true, ...RUNNING_STATE},
    {name: "InnerSystem", depth: 2, isGroup: false, ...RUNNING_STATE},
];

describe("system inspector summary", () => {
    test("a system shows its state, average time, group and order links, and its queries", () => {
        const summary = systemInspectorSummary(MOVE, TREE);
        expect(summary).toEqual({
            name: "MoveSystem",
            kindText: "System",
            kindLinkOrNone: undefined,
            rows: [
                {kind: "state", label: "State", text: "running", running: true},
                {kind: "text", label: "Average", text: "0.13 ms"},
                {kind: "links", label: "Group", names: ["TranslationSystemGroup"]},
                {kind: "links", label: "After", names: ["InputSystem"]},
                {kind: "links", label: "Before", names: []},
            ],
            childrenOrNone: undefined,
            showsQueries: true,
        });
    });

    test("a group lists its direct children and shows queries only when it has some; a rerun links to its group", () => {
        const group: EditorSystemDetails = {...MOVE, name: "TranslationSystemGroup", isGroup: true, groupPath: NO_NAMES, queries: []};
        expect([systemInspectorSummary(group, TREE).childrenOrNone, systemInspectorSummary(group, TREE).showsQueries]).toEqual([["MoveSystem", "InnerGroup"], false]);
        const rerun = systemInspectorSummary({...group, name: "TranslationAgain", rerunOf: "TranslationSystemGroup"}, TREE);
        expect([rerun.kindText, rerun.kindLinkOrNone]).toEqual(["Rerun of TranslationSystemGroup", "TranslationSystemGroup"]);
        expect(systemInspectorSummary({...MOVE, enabled: false}, TREE).rows[0]).toEqual({kind: "state", label: "State", text: "disabled", running: false});
    });

    test("a system that updates last says so after its order links", () => {
        expect(systemInspectorSummary({...MOVE, updateLast: true}, TREE).rows.slice(-2)).toEqual([
            {kind: "links", label: "Before", names: []},
            {kind: "text", label: "Last", text: "after all others in its group"},
        ]);
    });

    test("query lines list required, excluded and per-stream chips and leave out empty lines", () => {
        expect(systemQueryLines(MOVE.queries[0])).toEqual([
            {label: "requires", chips: [{typeName: "Velocity", access: "required"}]},
            {label: "excludes", chips: [{typeName: "Frozen", access: "excluded"}]},
            {label: "stream", chips: [{typeName: "LocalPosition", access: "write"}, {typeName: "Velocity", access: "read"}, {typeName: "Drag", access: "optional"}]},
        ]);
        expect(systemQueryLines({required: ["A"], excluded: [], streams: [{write: [], read: [], optional: []}]}).map(line => line.label)).toEqual(["requires"]);
        expect(systemQueryTitle(0)).toBe("Query 1");
    });

    test("a shared resource stands beside the components and says that it is one", () => {
        const lines = unorderedSystemLines({name: "ScoreTextSystem", runsFirst: false, shared: [{typeName: "Health", writes: true, otherWrites: false}, {typeName: "Score", writes: true, otherWrites: false, isResource: true}]});
        expect(lines.uses).toEqual([{label: "this one writes", chips: [{typeName: "Health", access: "write"}, {typeName: "Score (resource)", access: "write"}]}]);
    });

    test("a system that has not run its queries says that its access or its order is not known yet", () => {
        expect(queriesNoteOf({accessRecorded: false, orderChecked: false})).toBe(NOTHING_RECORDED_TEXT);
        expect(queriesNoteOf({accessRecorded: true, orderChecked: false})).toBe(ORDER_NOT_CHECKED_TEXT);
        expect(queriesNoteOf({accessRecorded: true, orderChecked: true})).toBeUndefined();
    });

    test("the change key covers the name, the details and a group's children", () => {
        const group: EditorSystemDetails = {...MOVE, name: "TranslationSystemGroup", isGroup: true};
        expect(systemInspectorKey("MoveSystem", undefined, TREE)).not.toBe(systemInspectorKey("MoveSystem", MOVE, TREE));
        expect(systemInspectorKey(group.name, group, TREE)).not.toBe(systemInspectorKey(group.name, group, TREE.slice(0, 2)));
        expect(systemInspectorKey(MOVE.name, MOVE, TREE)).toBe(systemInspectorKey(MOVE.name, MOVE, TREE.slice(0, 2)));
    });
});
