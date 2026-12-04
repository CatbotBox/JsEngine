import {describe, expect, test} from "../../engine/testing/harness";
import {parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene/sceneDocument";
import type {SceneDocument, SceneEntityRecord} from "../../engine/scene/sceneDocument";
import type {CollabOperation} from "../project/collabProtocol";
import {sceneDiffOperations} from "./collabSceneDiff";

const PARENT = 1;
const CHILD = 2;
const SIBLING = 3;
const CREATED = 7;
const CREATED_CHILD = 8;

function record(id: number, name: string, parent?: number, x = 0): SceneEntityRecord {
    return {id, name, enabled: true, components: {LocalPosition: {xyz: [x, 0, 0]}, ...(parent === undefined ? {} : {Parent: {entity: parent}})}};
}

function documentOf(entities: SceneEntityRecord[], resources?: SceneDocument["resources"]): SceneDocument {
    const document: SceneDocument = {format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities};
    if (resources !== undefined) document.resources = resources;
    return document;
}

function kindsOf(ops: readonly CollabOperation[]): string[] {
    return ops.map(op => op.kind === "reparent" || op.kind === "destroy" || op.kind === "rename" ? `${op.kind} ${op.target}` : op.kind);
}

describe("scene diff operations", () => {
    test("an unchanged scene needs no operations", () => {
        const scene = documentOf([record(PARENT, "Parent"), record(CHILD, "Child", PARENT)]);
        expect(sceneDiffOperations(scene, scene)).toEqual([]);
    });

    test("creations come first, then moves, then deletions, then property edits, and each carries its inverse", () => {
        const base = documentOf([record(PARENT, "Parent"), record(CHILD, "Child", PARENT), record(SIBLING, "Sibling")], {Weather: {wind: 1}});
        const current = documentOf([record(CHILD, "Child"), record(SIBLING, "Renamed", undefined, 5), record(CREATED, "Created"), record(CREATED_CHILD, "Inner", CREATED)], {Weather: {wind: 4}});
        const diffed = sceneDiffOperations(base, current);
        expect(kindsOf(diffed.map(each => each.op))).toEqual([
            "instantiate", `reparent ${CHILD}`, `reparent ${SIBLING}`, `reparent ${CREATED}`, `destroy ${PARENT}`, `rename ${SIBLING}`, "setFields", "setResource",
        ]);
        const created = diffed[0].op;
        expect(created.kind === "instantiate" ? [created.recordIds, parseSceneDocument(created.documentText).entities.map(entity => entity.name)] : undefined)
            .toEqual([[CREATED, CREATED_CHILD], ["Created", "Inner"]]);
        expect(diffed[0].inverse).toEqual([{kind: "destroy", target: CREATED}]);
        const restore = diffed[4].inverse[0];
        expect(restore.kind === "instantiate" ? [restore.recordIds, restore.parent] : undefined).toEqual([[PARENT], null]);
        expect(diffed[1].inverse).toEqual([{kind: "reparent", target: CHILD, parent: PARENT, after: null, transform: {LocalPosition: {xyz: [0, 0, 0]}, LocalRotation: null, LocalScale: null}}]);
        expect(diffed[6]).toEqual({
            op: {kind: "setFields", edits: [{target: SIBLING, typeName: "LocalPosition", key: "xyz", value: [5, 0, 0]}]},
            inverse: [{kind: "setFields", edits: [{target: SIBLING, typeName: "LocalPosition", key: "xyz", value: [0, 0, 0]}]}],
        });
        expect(diffed[7]).toEqual({op: {kind: "setResource", typeName: "Weather", key: "wind", value: 4}, inverse: [{kind: "setResource", typeName: "Weather", key: "wind", value: 1}]});
    });

    test("added and removed components become component operations with the values to restore", () => {
        const base = documentOf([{id: PARENT, name: "Lamp", enabled: true, components: {Sprite: {tint: "red"}}}]);
        const current = documentOf([{id: PARENT, name: "Lamp", enabled: false, components: {Light: {range: 3}}}]);
        expect(sceneDiffOperations(base, current)).toEqual([
            {op: {kind: "setEnabled", target: PARENT, enabled: false}, inverse: [{kind: "setEnabled", target: PARENT, enabled: true}]},
            {op: {kind: "addComponent", target: PARENT, typeName: "Light", values: {range: 3}}, inverse: [{kind: "removeComponent", target: PARENT, typeName: "Light"}]},
            {op: {kind: "removeComponent", target: PARENT, typeName: "Sprite"}, inverse: [{kind: "addComponent", target: PARENT, typeName: "Sprite", values: {tint: "red"}}]},
        ]);
    });
});
