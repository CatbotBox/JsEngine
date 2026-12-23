import {describe, expect, test} from "../testing/harness";
import {nextEntityIdOf, withNextEntityId} from "./nextEntityId";
import {parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, sceneDocumentText} from "./sceneDocument";
import type {SceneDocument} from "./sceneDocument";

function documentWith(ids: readonly number[], nextEntityId?: number): SceneDocument {
    return parseSceneDocument({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        ...(nextEntityId === undefined ? {} : {nextEntityId}),
        entities: ids.map(id => ({id, name: null, enabled: true, components: {}})),
    });
}

describe("next entity id", () => {
    test("follows the highest id, unless the file says a higher one", () => {
        expect([documentWith([]), documentWith([2, 7, 3]), documentWith([2, 7, 3], 12), documentWith([2, 7], 5)].map(nextEntityIdOf)).toEqual([1, 8, 12, 8]);
    });

    test("is written only when it differs from the highest id + 1, before the entities", () => {
        expect(withNextEntityId(documentWith([2, 7], 12), 8).nextEntityId).toBeUndefined();
        const listed = withNextEntityId(documentWith([2, 7]), 12);
        expect(Object.keys(listed)).toEqual(["format", "version", "nextEntityId", "entities"]);
        expect(parseSceneDocument(sceneDocumentText(listed)).nextEntityId).toBe(12);
    });

    test("a file with a wrong one is refused, naming the key", () => {
        expect(() => documentWith([1], 0)).toThrow("nextEntityId must be a whole number >= 1, got 0");
    });
});
