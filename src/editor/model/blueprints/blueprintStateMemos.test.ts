import {describe, expect, test} from "../../../engine/testing/harness";
import {BlueprintStateMemos} from "./blueprintStateMemos";
import {reportFor, sampleState, sampleText, TEST_TEXT_MEASURE} from "./blueprintTestGraph";

const WIDER_MEASURE = {...TEST_TEXT_MEASURE, graphUnitsPerCharacter: TEST_TEXT_MEASURE.graphUnitsPerCharacter * 2};

describe("blueprint state memos", () => {
    test("text, document and layout are computed once per state, report and text measure", () => {
        const memos = new BlueprintStateMemos("graph.blueprint.json");
        const state = sampleState(), report = reportFor(state);
        const document = memos.documentOf(state);
        expect([memos.textOf(state), memos.documentOf(state) === document]).toEqual([sampleText(), true]);
        const layout = memos.layoutOf(document, report, TEST_TEXT_MEASURE);
        expect([memos.layoutOf(document, report, TEST_TEXT_MEASURE) === layout, memos.layoutOf(document, undefined, TEST_TEXT_MEASURE) === layout]).toEqual([true, false]);
        const measured = memos.layoutOf(document, report, TEST_TEXT_MEASURE);
        expect([memos.layoutOf(document, report, WIDER_MEASURE) === measured, memos.layoutOf(document, report, WIDER_MEASURE) === memos.layoutOf(document, report, WIDER_MEASURE)]).toEqual([false, true]);
    });

    test("a state that is not a blueprint throws when its document is asked for", () => {
        expect(() => new BlueprintStateMemos("graph.blueprint.json").documentOf({format: "other"})).toThrow("format");
    });
});
