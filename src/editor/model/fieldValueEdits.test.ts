import {describe, expect, test} from "../../engine/testing/harness";
import type {SceneJsonValue} from "../../engine/scene";
import type {EditorFieldValue} from "../editorProtocol";
import {FieldValueEdits, showsStoredValues} from "./fieldValueEdits";

interface Commit {
    readonly before: readonly EditorFieldValue[];
    readonly after: readonly SceneJsonValue[];
    readonly coalesceKey: string | undefined;
}

const EDITING = true;
const NOT_EDITING = false;
const GESTURE = "gesture:1";
const STORE_FAILS = undefined;

function recordingEdits(store: (after: readonly SceneJsonValue[]) => readonly EditorFieldValue[] | undefined = after => after): {edits: FieldValueEdits, commits: Commit[]} {
    const commits: Commit[] = [];
    const edits = new FieldValueEdits((before, after, coalesceKey) => {
        commits.push({before, after, coalesceKey});
        return Promise.resolve(store(after));
    });
    return {edits, commits};
}

describe("FieldValueEdits", () => {
    test("incoming values are always kept but drawn only while the field is not being edited", () => {
        const {edits} = recordingEdits();
        expect(edits.show([1, 2], NOT_EDITING)).toBe(true);
        expect(edits.show([3, 4], EDITING)).toBe(false);
        expect(edits.values).toEqual([3, 4]);
    });

    test("a commit sends the shown values as before and keeps what the world stored", async () => {
        const {edits, commits} = recordingEdits(after => after.map(value => Math.fround(value as number)));
        edits.show([1, 2], NOT_EDITING);
        const outcome = await edits.commit([0.1, 0.1], undefined);
        expect(commits).toEqual([{before: [1, 2], after: [0.1, 0.1], coalesceKey: undefined}]);
        expect(outcome).toEqual({kind: "stored", values: [Math.fround(0.1), Math.fround(0.1)]});
        expect(edits.values).toEqual([Math.fround(0.1), Math.fround(0.1)]);
    });

    test("unchanged values are not sent, except inside a gesture where the step still joins the gesture", async () => {
        const {edits, commits} = recordingEdits();
        edits.show([5], NOT_EDITING);
        expect((await edits.commit([5], undefined)).kind).toBe("unchanged");
        expect((await edits.commit([5], GESTURE)).kind).toBe("stored");
        expect(commits.map(commit => commit.coalesceKey)).toEqual([GESTURE]);
    });

    test("a commit the workspace refuses restores the values shown before it", async () => {
        const {edits} = recordingEdits(() => STORE_FAILS);
        edits.show(["a"], NOT_EDITING);
        expect((await edits.commit(["b"], undefined)).kind).toBe("failed");
        expect(edits.values).toEqual(["a"]);
    });

    test("stored values are drawn after a commit unless the field is being edited, where only a finished gesture step redraws", () => {
        expect(showsStoredValues(NOT_EDITING, undefined)).toBe(true);
        expect(showsStoredValues(EDITING, undefined)).toBe(false);
        expect(showsStoredValues(EDITING, GESTURE)).toBe(true);
    });
});
