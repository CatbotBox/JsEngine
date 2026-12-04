import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {UNPARENT_TARGET} from "../../engine/ui/tree/hierarchyDrop";
import type {HierarchyLink} from "../../engine/ui/tree/hierarchyDrop";
import type {EditorEntitySummary} from "../editorProtocol";
import {acceptsHierarchyDrag, EMPTY_AREA_DROP, entityRowDrop, sceneGroupDrop} from "./hierarchyDrops";
import type {HierarchyDropWorkspace} from "./hierarchyDrops";
import type {SceneGroup} from "./sceneHierarchy";

const MAIN_SCENE = 1;
const LEVEL_SCENE = 2;
const ROOT = 1 as Entity;
const CHILD = 2 as Entity;
const OTHER_ROOT = 3 as Entity;
const LEVEL_ROOT = 4 as Entity;
const FIRST = 0;
const SECOND = 1;
const THIRD = 2;
const EXPANDED = true;
const LOADED = true;
const UNLOADED = false;
const COLLAPSED = false;

function summary(entity: Entity, parent: Entity | null, siblingIndex: number, sceneId: number): EditorEntitySummary {
    return {entity, recordId: null, name: null, enabled: true, parent, siblingIndex, prefabSourcePath: null, componentTypeNames: [], sceneId};
}

const SUMMARIES = [summary(ROOT, null, FIRST, MAIN_SCENE), summary(CHILD, ROOT, FIRST, MAIN_SCENE), summary(OTHER_ROOT, null, SECOND, MAIN_SCENE), summary(LEVEL_ROOT, null, THIRD, LEVEL_SCENE)];
const LINKS: HierarchyLink<Entity>[] = SUMMARIES.map(({entity, parent, siblingIndex}) => ({entity, parent, siblingIndex}));
const WORKSPACE: HierarchyDropWorkspace = {
    scenes: {worldScenes: {activeSceneId: MAIN_SCENE}},
    summaryOf: entity => SUMMARIES.find(found => found.entity === entity),
    links: () => LINKS,
};

function group(sceneId: number | null, loaded: boolean): SceneGroup {
    return {key: `world:${sceneId}`, entry: undefined, sceneId, label: "scene", path: null, active: false, loaded, dirty: false, start: false, roots: []};
}

describe("hierarchy drops shared by the DOM Hierarchy and the editor app's", () => {
    test("a row drop targets before, into or after the row, and after an expanded row means its first child slot", () => {
        const root = {summary: SUMMARIES[0], expanded: EXPANDED};
        expect(entityRowDrop(root, "before", LINKS)).toEqual({target: {parent: null, before: ROOT}, sceneId: MAIN_SCENE});
        expect(entityRowDrop(root, "onto", LINKS)).toEqual({target: {parent: ROOT, before: null}, sceneId: MAIN_SCENE});
        expect(entityRowDrop(root, "after", LINKS)).toEqual({target: {parent: ROOT, before: CHILD}, sceneId: MAIN_SCENE});
        expect(entityRowDrop({...root, expanded: COLLAPSED}, "after", LINKS)).toEqual({target: {parent: null, before: OTHER_ROOT}, sceneId: MAIN_SCENE});
    });

    test("a scene row takes roots only while loaded and bound to a world scene; the empty area unparents anywhere", () => {
        expect(sceneGroupDrop(group(MAIN_SCENE, LOADED))).toEqual({target: UNPARENT_TARGET, sceneId: MAIN_SCENE});
        expect(sceneGroupDrop(group(MAIN_SCENE, UNLOADED))).toBeUndefined();
        expect(sceneGroupDrop(group(null, LOADED))).toBeUndefined();
        expect(EMPTY_AREA_DROP).toEqual({target: UNPARENT_TARGET, sceneId: undefined});
    });

    test("entities may not drop into their own subtree or into another scene; assets land only in the active scene", () => {
        const onto = (entity: Entity) => entityRowDrop({summary: SUMMARIES.find(found => found.entity === entity)!, expanded: COLLAPSED}, "onto", LINKS);
        expect(acceptsHierarchyDrag(WORKSPACE, {kind: "entities", entities: [OTHER_ROOT]}, onto(ROOT))).toBe(true);
        expect(acceptsHierarchyDrag(WORKSPACE, {kind: "entities", entities: [ROOT]}, onto(CHILD))).toBe(false);
        expect(acceptsHierarchyDrag(WORKSPACE, {kind: "entities", entities: [ROOT]}, sceneGroupDrop(group(LEVEL_SCENE, LOADED))!)).toBe(false);
        expect(acceptsHierarchyDrag(WORKSPACE, {kind: "entities", entities: [ROOT]}, EMPTY_AREA_DROP)).toBe(true);
        const prefab = {kind: "asset" as const, path: "prefabs/a.prefab.json", fileKind: "prefab" as const, movedPaths: []};
        expect(acceptsHierarchyDrag(WORKSPACE, prefab, sceneGroupDrop(group(MAIN_SCENE, LOADED))!)).toBe(true);
        expect(acceptsHierarchyDrag(WORKSPACE, prefab, sceneGroupDrop(group(LEVEL_SCENE, LOADED))!)).toBe(false);
        expect(acceptsHierarchyDrag(WORKSPACE, prefab, onto(LEVEL_ROOT))).toBe(true);
    });
});
