import {describe, expect, test} from "../../engine/testing/harness";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, sceneDocumentText} from "../../engine/scene/sceneDocument";
import type {SceneEntityRecord, SceneFieldValues} from "../../engine/scene/sceneDocument";
import {sceneContentOf} from "./sceneContent";

const A: SceneEntityRecord = {id: 1, name: "A", enabled: true, components: {}};
const B: SceneEntityRecord = {id: 2, name: "B", enabled: true, components: {Parent: {entity: 1}}};
const C: SceneEntityRecord = {id: 3, name: "C", enabled: true, components: {Parent: {entity: 1}}};

function contentOf(entities: SceneEntityRecord[], resources?: {[name: string]: SceneFieldValues}): Promise<string> {
    return sceneContentOf(sceneDocumentText({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities, ...(resources === undefined ? {} : {resources})}));
}

describe("scene content", () => {
    test("is the same for documents that list the same entities in another order", async () => {
        const inOrder = await contentOf([A, B, C]);
        expect(await contentOf([A, {...C, siblingIndex: 1}, {...B, siblingIndex: 0}])).toBe(inOrder);
        expect(await contentOf([B, C, A])).toBe(inOrder);
    });

    test("differs when siblings swap places, a value changes or a resource changes", async () => {
        const contents = [
            await contentOf([A, B, C]),
            await contentOf([A, C, B]),
            await contentOf([A, B, {...C, enabled: false}]),
            await contentOf([A, B, {...C, components: {}}]),
            await contentOf([A, B, C], {Goal: {score: 1}}),
            await contentOf([A, B, C], {Goal: {score: 2}}),
        ];
        expect(new Set(contents).size).toBe(contents.length);
    });
});
