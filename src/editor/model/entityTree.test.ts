import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorEntitySummary} from "../editorProtocol";
import {buildEntityTree} from "./entityTree";

const SCENE_ID = 1;

function summary(entity: number, name: string | null, parent: number | null, siblingIndex = 0, componentTypeNames: readonly string[] = []): EditorEntitySummary {
    return {entity: entity as Entity, recordId: null, name, enabled: true, parent: parent as Entity | null, siblingIndex, prefabSourcePath: null, componentTypeNames, sceneId: SCENE_ID};
}

describe("buildEntityTree", () => {
    test("nests entity summaries by parent and sibling index", () => {
        const roots = buildEntityTree([summary(1, "late root", null, 1), summary(2, "first root", null, 0), summary(3, "b", 2, 1), summary(4, "a", 2, 0)]);
        expect(roots.map(root => root.item.name)).toEqual(["first root", "late root"]);
        expect(roots[0].children.map(child => child.item.name)).toEqual(["a", "b"]);
    });
});
