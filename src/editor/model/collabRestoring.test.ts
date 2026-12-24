import {describe, expect, test} from "../../engine/testing/harness";
import type {CollabFieldEdit, CollabOperation} from "../project/collabProtocol";
import {newWritesOf, splitByWritten, withoutFieldEditsOf} from "./collabRestoring";
import type {DiffedOperation} from "./collabSceneDiff";
import {writtenKeysOf} from "./collabWrites";
import {componentField, NAME_FIELD} from "./writtenFields";

const PATH = "scenes/level.scene.json";
const LAMP = 3;
const DOOR = 4;
const CREATED = 7;
const CREATED_CHILD = 8;

function lightEdit(target: number, key: string, value: number): CollabFieldEdit {
    return {target, typeName: "Light", key, value};
}

function setFields(...edits: CollabFieldEdit[]): CollabOperation {
    return {kind: "setFields", edits};
}

function renamed(target: number, name: string): CollabOperation {
    return {kind: "rename", target, name};
}

function diffed(op: CollabOperation, ...inverse: CollabOperation[]): DiffedOperation {
    return {op, inverse};
}

function keysOf(...ops: CollabOperation[]): Set<string> {
    return writtenKeysOf(ops.map(op => ({path: PATH, op})));
}

function opsOf(split: readonly DiffedOperation[]): CollabOperation[] {
    return split.map(({op}) => op);
}

describe("splitting restored edits by what the others wrote", () => {
    test("splits one edit of several fields, each with the way back of its own field", () => {
        const both = diffed(setFields(lightEdit(LAMP, "range", 5), lightEdit(LAMP, "power", 2)), setFields(lightEdit(LAMP, "range", 1), lightEdit(LAMP, "power", 1)));
        expect(splitByWritten(PATH, [both], keysOf(setFields(lightEdit(LAMP, "range", 9))))).toEqual({
            known: [diffed(setFields(lightEdit(LAMP, "range", 5)), setFields(lightEdit(LAMP, "range", 1)))],
            unknown: [diffed(setFields(lightEdit(LAMP, "power", 2)), setFields(lightEdit(LAMP, "power", 1)))],
        });
    });

    test("a component the others removed or added again knows every field of it", () => {
        const range = diffed(setFields(lightEdit(LAMP, "range", 5)), setFields(lightEdit(LAMP, "range", 1)));
        for (const op of [{kind: "removeComponent", target: LAMP, typeName: "Light"}, {kind: "addComponent", target: LAMP, typeName: "Light", values: {}}] satisfies CollabOperation[]) {
            expect(splitByWritten(PATH, [range], keysOf(op)).known).toEqual([range]);
        }
    });

    test("a component added here stays unknown when the others only wrote to another component or entity", () => {
        const added = diffed({kind: "addComponent", target: LAMP, typeName: "Light", values: {range: 5}}, {kind: "removeComponent", target: LAMP, typeName: "Light"});
        const others = keysOf(renamed(LAMP, "Torch"), {kind: "addComponent", target: DOOR, typeName: "Light", values: {range: 5}});
        expect(splitByWritten(PATH, [added], others)).toEqual({known: [], unknown: [added]});
    });

    test("leaves out only the field edits written again here", () => {
        const name = diffed(renamed(LAMP, "Torch"), renamed(LAMP, "Lamp"));
        const added = diffed({kind: "addComponent", target: LAMP, typeName: "Light", values: {}}, {kind: "removeComponent", target: LAMP, typeName: "Light"});
        const range = diffed(setFields(lightEdit(DOOR, "range", 5)), setFields(lightEdit(DOOR, "range", 1)));
        const own = keysOf(renamed(LAMP, "Lantern"), {kind: "addComponent", target: LAMP, typeName: "Light", values: {}});
        expect(opsOf(withoutFieldEditsOf(PATH, [name, added, range], own))).toEqual([added.op, range.op]);
    });
});

describe("what is new in an edit of the others", () => {
    const restored = [
        diffed(renamed(LAMP, "Torch"), renamed(LAMP, "Lamp")),
        diffed(setFields(lightEdit(LAMP, "range", 5)), setFields(lightEdit(LAMP, "range", 1))),
    ];

    test("nothing, when it only says what was here before", () => {
        expect(newWritesOf(PATH, renamed(LAMP, "Torch"), restored)).toEqual([]);
        expect(newWritesOf(PATH, setFields(lightEdit(LAMP, "range", 5)), restored)).toEqual([]);
    });

    test("another value, and the fields that weren't here before", () => {
        expect(newWritesOf(PATH, renamed(LAMP, "Lantern"), restored)).toEqual([{path: PATH, record: LAMP, field: NAME_FIELD}]);
        expect(newWritesOf(PATH, setFields(lightEdit(LAMP, "range", 5), lightEdit(LAMP, "power", 2)), restored)).toEqual([{path: PATH, record: LAMP, field: componentField("Light", "power")}]);
    });

    test("nothing, when it creates an entity that was here before with other values", () => {
        const created = (documentText: string, ...recordIds: number[]): CollabOperation => ({kind: "instantiate", documentText, recordIds, parent: null, after: null, prefabSourcePath: null});
        const before = [diffed(created("b", CREATED))];
        expect(newWritesOf(PATH, created("a", CREATED), before)).toEqual([]);
        expect(newWritesOf(PATH, created("a", CREATED, CREATED_CHILD), before).length > 0).toBe(true);
    });
});
