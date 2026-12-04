import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorEntitySummary, ListEntitiesResult} from "../editorProtocol";
import {entityPathKeys, selectionAfterReload} from "./sceneReloadSelection";

const LEVEL = "scenes/level.scene.json";
const SCENE_BEFORE = 1;
const SCENE_AFTER = 7;

function summary(entity: number, name: string | null, parent: number | null, siblingIndex: number, sceneId: number): EditorEntitySummary {
    return {entity: entity as Entity, recordId: null, name, enabled: true, parent: parent as Entity | null, siblingIndex, prefabSourcePath: null, componentTypeNames: [], sceneId};
}

function listing(sceneId: number, entities: readonly EditorEntitySummary[]): ListEntitiesResult {
    return {entities, scenes: [{id: sceneId, path: LEVEL}], activeSceneId: sceneId, editedSceneIds: []};
}

describe("selection across a scene reload", () => {
    test("keys follow the scene path, the name chain and the order among same-named siblings", () => {
        const keys = entityPathKeys(listing(SCENE_BEFORE, [
            summary(1, "Level", null, 0, SCENE_BEFORE),
            summary(2, "Door", 1, 0, SCENE_BEFORE),
            summary(3, "Door", 1, 1, SCENE_BEFORE),
        ]));
        expect([...keys.values()]).toEqual([`${LEVEL}/Level#0`, `${LEVEL}/Level#0/Door#0`, `${LEVEL}/Level#0/Door#1`]);
    });

    test("selected entities map to the entities at the same place in the reloaded scene, and vanished ones drop out", () => {
        const before = listing(SCENE_BEFORE, [
            summary(1, "Level", null, 0, SCENE_BEFORE),
            summary(2, "Door", 1, 0, SCENE_BEFORE),
            summary(3, "Window", 1, 1, SCENE_BEFORE),
        ]);
        const after = listing(SCENE_AFTER, [
            summary(10, "Level", null, 0, SCENE_AFTER),
            summary(11, "Lamp", 10, 0, SCENE_AFTER),
            summary(12, "Door", 10, 1, SCENE_AFTER),
        ]);
        expect(selectionAfterReload(before, after, [2 as Entity, 3 as Entity, 1 as Entity])).toEqual([12 as Entity, 10 as Entity]);
    });
});
