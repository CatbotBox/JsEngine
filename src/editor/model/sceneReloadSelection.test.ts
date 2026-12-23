import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorEntitySummary, EditorRecordId, ListEntitiesResult} from "../editorProtocol";
import {entityPathKeys, selectionAfterReload} from "./sceneReloadSelection";

const LEVEL = "scenes/level.scene.json";
const SCENE_BEFORE = 1;
const SCENE_AFTER = 7;
const UNRECORDED: EditorRecordId = null;

function summary(entity: number, name: string | null, parent: number | null, siblingIndex: number, sceneId: number, recordId: EditorRecordId = UNRECORDED): EditorEntitySummary {
    return {entity: entity as Entity, recordId, name, enabled: true, parent: parent as Entity | null, siblingIndex, prefabSourcePath: null, componentTypeNames: [], sceneId};
}

function listing(sceneId: number, entities: readonly EditorEntitySummary[]): ListEntitiesResult {
    return {entities, scenes: [{id: sceneId, path: LEVEL}], nextRecordIds: [], activeSceneId: sceneId, editedSceneIds: []};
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

    test("without record ids, selected entities map to the entities at the same place in the reloaded scene, and vanished ones drop out", () => {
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

    test("with record ids, a selected entity follows its id through a rename or move, and one whose id is gone drops out", () => {
        const before = listing(SCENE_BEFORE, [
            summary(1, "Level", null, 0, SCENE_BEFORE, 2),
            summary(2, "Door", 1, 0, SCENE_BEFORE, 5),
            summary(3, "Window", 1, 1, SCENE_BEFORE, 7),
        ]);
        const after = listing(SCENE_AFTER, [
            summary(10, "Level", null, 0, SCENE_AFTER, 2),
            summary(11, "Portal", null, 1, SCENE_AFTER, 5),
            summary(12, "Door", 10, 0, SCENE_AFTER, 8),
            summary(13, "Window", 10, 1, SCENE_AFTER, 9),
        ]);
        expect(selectionAfterReload(before, after, [2 as Entity, 3 as Entity, 1 as Entity])).toEqual([11 as Entity, 10 as Entity]);
    });

    test("an entity without a record id still matches by its name chain", () => {
        const before = listing(SCENE_BEFORE, [summary(1, "Level", null, 0, SCENE_BEFORE, 2), summary(2, "Spawned", 1, 0, SCENE_BEFORE)]);
        const after = listing(SCENE_AFTER, [summary(10, "Level", null, 0, SCENE_AFTER, 2), summary(11, "Spawned", 10, 0, SCENE_AFTER)]);
        expect(selectionAfterReload(before, after, [2 as Entity])).toEqual([11 as Entity]);
    });
});
