import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {parseSceneDocument, SCENE_DOCUMENT_VERSION} from "../../engine/scene/sceneDocument";
import type {EditorComponentDetails, EditorEntityDetails, EditorEntitySummary} from "../editorProtocol";
import {componentOfIndex, fieldValuesOf, mixedValueOf, sharedComponents} from "./multiSelection";
import {
    documentRootCount,
    prefabInstanceRootOf,
    withoutPrefabInstances,
} from "./prefabInstancePaths";

const SCENE_ID = 1;

function component(typeName: string, fields: EditorComponentDetails["fields"]): EditorComponentDetails {
    return {typeName, inspectable: true, inferred: false, fields};
}

function details(entity: number, components: readonly EditorComponentDetails[]): EditorEntityDetails {
    return {entity: entity as Entity, recordId: null, name: null, enabled: true, parent: null, siblingIndex: 0, prefabSourcePath: null, components};
}

describe("multi-selection", () => {
    const first = details(1, [component("LocalPosition", {xyz: [0, 1, 2]}), component("Sprite", {opacity: 1}), component("Spin", {speed: 2})]);
    const second = details(2, [component("Spin", {speed: 3}), component("LocalPosition", {xyz: [0, 5, 2]})]);

    test("equal values show as one value, differing ones as mixed", () => {
        expect(mixedValueOf([1, 1])).toEqual({mixed: false, value: 1});
        expect(mixedValueOf([1, 2])).toEqual({mixed: true, first: 1});
        expect(mixedValueOf([[0, 1, 2], [0, 1, 2]])).toEqual({mixed: false, value: [0, 1, 2]});
        expect(mixedValueOf([])).toBeUndefined();
    });

    test("a vector component is compared on its own, so equal axes stay editable as one value", () => {
        const values = fieldValuesOf(sharedComponents([first, second])[0], "xyz");
        expect(mixedValueOf(componentOfIndex(values, 0))).toEqual({mixed: false, value: 0});
        expect(mixedValueOf(componentOfIndex(values, 1))).toEqual({mixed: true, first: 1});
    });
});

function summary(entity: number, parent: number | null, siblingIndex: number, prefabSourcePath: string | null = null): EditorEntitySummary {
    return {entity: entity as Entity, recordId: null, name: null, enabled: true, parent: parent as Entity | null, siblingIndex, prefabSourcePath, componentTypeNames: [], sceneId: SCENE_ID};
}

describe("prefab instance paths", () => {
    const summaries = new Map([
        summary(1, null, 0, "prefabs/ship.prefab.json"),
        summary(2, 1, 0),
        summary(3, 1, 1),
        summary(4, 3, 0),
        summary(5, null, 1),
    ].map(entry => [entry.entity, entry]));
    const lookup = (entity: Entity) => summaries.get(entity);

    test("the instance root is the nearest ancestor that carries a prefab source", () => {
        expect(prefabInstanceRootOf(4 as Entity, lookup)).toBe(1);
        expect(prefabInstanceRootOf(1 as Entity, lookup)).toBe(1);
        expect(prefabInstanceRootOf(5 as Entity, lookup)).toBeUndefined();
    });

    test("a prefab document counts its roots and drops instance data", () => {
        const document = parseSceneDocument({
            format: "jsengine-scene",
            version: SCENE_DOCUMENT_VERSION,
            entities: [
                {id: 1, name: "ship", enabled: true, components: {PrefabInstance: {sourcePath: "a", overrides: []}}},
                {id: 2, name: "gun", enabled: true, components: {Parent: {entity: 1}}},
            ],
        });
        expect(documentRootCount(document)).toBe(1);
        const stripped = withoutPrefabInstances(document);
        expect(Object.keys(stripped.entities[0].components)).toEqual([]);
        expect(stripped.entities[1]).toBe(document.entities[1]);
    });
});
