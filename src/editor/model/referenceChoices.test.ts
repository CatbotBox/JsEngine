import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorEntitySummary} from "../editorProtocol";
import {assetFieldChoices, ENTITY_CHOICE_LIMIT, entityFieldChoices, NO_REFERENCE_LABEL} from "./referenceChoices";

const NULLABLE = true;
const REQUIRED = false;
const NO_SHOWN_VALUE = undefined;

function summary(entity: number, name: string | null): EditorEntitySummary {
    return {entity: entity as Entity, recordId: null, name, enabled: true, parent: null, siblingIndex: 0, prefabSourcePath: null, componentTypeNames: [], sceneId: 1};
}

describe("reference field choices", () => {
    test("an entity field offers (none) when nullable, then the listed entities by name or number", () => {
        const summaries = [summary(3, "hero"), summary(4, null)];
        expect(entityFieldChoices(summaries, NULLABLE, 3)).toEqual([{label: NO_REFERENCE_LABEL, value: null}, {label: "hero", value: 3}, {label: "Entity 4", value: 4}]);
        expect(entityFieldChoices(summaries, REQUIRED, NO_SHOWN_VALUE).map(choice => choice.value)).toEqual([3, 4]);
    });

    test("a shown entity past the limit or not listed at all, and a null in a required field, are added so the value can be shown", () => {
        const many = Array.from({length: ENTITY_CHOICE_LIMIT + 1}, (_, index) => summary(index + 1, `e${index + 1}`));
        expect(entityFieldChoices(many, REQUIRED, ENTITY_CHOICE_LIMIT + 1).at(-1)).toEqual({label: `e${ENTITY_CHOICE_LIMIT + 1}`, value: ENTITY_CHOICE_LIMIT + 1});
        expect(entityFieldChoices([summary(3, "hero")], REQUIRED, 9).at(-1)).toEqual({label: "Entity 9 (not listed)", value: 9});
        expect(entityFieldChoices([summary(3, "hero")], REQUIRED, null).at(-1)).toEqual({label: NO_REFERENCE_LABEL, value: null});
    });

    test("an asset field offers (none) and then each path as a path value", () => {
        expect(assetFieldChoices(["a.png", "b.png"])).toEqual([{label: NO_REFERENCE_LABEL, value: null}, {label: "a.png", value: {path: "a.png"}}, {label: "b.png", value: {path: "b.png"}}]);
    });
});
