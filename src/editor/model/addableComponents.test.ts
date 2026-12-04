import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorEntityDetails, EditorEntitySummary} from "../editorProtocol";
import {addableComponentLabel, componentsInEverySelected, requiredFieldCandidates} from "./addableComponents";
import {animationClipOptions, FIRST_CLIP_LABEL, MISSING_CLIP_SUFFIX, sharedAnimationPath} from "./animationClipChoices";

function summary(entity: number): EditorEntitySummary {
    return {entity: entity as Entity, recordId: null, name: null, enabled: true, parent: null, siblingIndex: 0, prefabSourcePath: null, componentTypeNames: [], sceneId: 1};
}

function details(entity: number, typeNames: readonly string[]): EditorEntityDetails {
    return {...summary(entity), components: typeNames.map(typeName => ({typeName, inspectable: true, inferred: false, fields: {}}))};
}

describe("addable components and clip choices", () => {
    test("Add Component leaves out what every selected entity has, labels inferred ones and offers other entities for required fields", () => {
        expect([...componentsInEverySelected([details(1, ["A", "B"]), details(2, ["B", "C"])])]).toEqual(["B"]);
        expect(addableComponentLabel({typeName: "Probe", inferred: true})).toBe("Probe (inferred)");
        expect(requiredFieldCandidates([summary(1), summary(2), summary(3)], [2 as Entity]).map(found => found.entity)).toEqual([1, 3]);
    });

    test("clip choices start with the first clip, keep a missing current clip and come from one shared animation path", () => {
        expect(animationClipOptions(["idle"], "gone")).toEqual([{value: "", label: FIRST_CLIP_LABEL}, {value: "idle", label: "idle"}, {value: "gone", label: `gone${MISSING_CLIP_SUFFIX}`}]);
        expect([sharedAnimationPath([{path: "a"}, {path: "a"}]), sharedAnimationPath([{path: "a"}, {path: "b"}]), sharedAnimationPath(undefined)]).toEqual(["a", undefined, undefined]);
    });
});
