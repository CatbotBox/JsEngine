import {describe, expect, test} from "../../../engine/testing/harness";
import {BlueprintStateMemos} from "./blueprintStateMemos";
import {reportFor, sampleState, sampleText} from "./blueprintTestGraph";

describe("blueprint state memos", () => {
    test("text, document and layout are computed once per state and report", () => {
        const memos = new BlueprintStateMemos("graph.blueprint.json");
        const state = sampleState(), report = reportFor(state);
        const document = memos.documentOf(state);
        expect([memos.textOf(state), memos.documentOf(state) === document]).toEqual([sampleText(), true]);
        const layout = memos.layoutOf(document, report);
        expect([memos.layoutOf(document, report) === layout, memos.layoutOf(document, undefined) === layout]).toEqual([true, false]);
    });

    test("a state that is not a blueprint throws when its document is asked for", () => {
        expect(() => new BlueprintStateMemos("graph.blueprint.json").documentOf({format: "other"})).toThrow("format");
    });
});
