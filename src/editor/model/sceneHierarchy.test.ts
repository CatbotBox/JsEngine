import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {NO_SCENE_ID} from "../../engine/scene/sceneInstance";
import type {EditorEntitySummary} from "../editorProtocol";
import {buildEntityTree} from "./entityTree";
import {NO_WORLD_SCENES, sceneGroups} from "./sceneHierarchy";
import {SceneTabs} from "./sceneTabs";
import type {SceneEntry} from "./sceneTabs";

const MAIN = "scenes/main.scene.json";
const LEVEL = "scenes/level.scene.json";
const EXTRA = "scenes/extra.scene.json";
const MAIN_ID = 1;
const LEVEL_ID = 2;
const GAME_SCENE_ID = 9;
const WORLD = {scenes: [{id: GAME_SCENE_ID, path: "scenes/game.scene.json"}], activeSceneId: MAIN_ID};

function summary(entity: number, name: string, parent: number | null, sceneId: number, siblingIndex = 0): EditorEntitySummary {
    return {entity: entity as Entity, recordId: null, name, enabled: true, parent: parent as Entity | null, siblingIndex, prefabSourcePath: null, componentTypeNames: [], sceneId};
}

function entries(): SceneEntry[] {
    const tabs = new SceneTabs<undefined>(() => undefined);
    return [tabs.entry(MAIN, MAIN_ID), tabs.entry(LEVEL, LEVEL_ID), tabs.entry(EXTRA, null, false)];
}

const ENTITIES: readonly EditorEntitySummary[] = [
    summary(10, "Camera", null, MAIN_ID, 0),
    summary(11, "Player", 10, MAIN_ID, 0),
    summary(20, "Door", null, LEVEL_ID, 1),
    summary(30, "Spawned", null, GAME_SCENE_ID, 2),
];

describe("multi-scene hierarchy", () => {
    test("each tab scene is a group with its roots, in tab order, then scenes the tab does not know", () => {
        const groups = sceneGroups(entries(), {...WORLD, activeSceneId: LEVEL_ID}, buildEntityTree(ENTITIES), MAIN);
        expect(groups.map(group => group.label)).toEqual(["main", "level", "extra", "game"]);
        expect(groups.map(group => group.roots.map(root => root.item.name))).toEqual([["Camera"], ["Door"], [], ["Spawned"]]);
        expect(groups.map(group => [group.loaded, group.start])).toEqual([[true, true], [true, false], [false, false], [true, false]]);
        expect(groups[3].entry).toBeUndefined();
    });

    test("an entry the world holds no scene for collects the roots of no scene once", () => {
        const tabs = new SceneTabs<undefined>(() => undefined);
        const untitled = tabs.entry(null, null);
        const empty = tabs.entry(LEVEL, null);
        const roots = buildEntityTree([summary(1, "Loose", null, NO_SCENE_ID)]);
        const groups = sceneGroups([untitled, empty], NO_WORLD_SCENES, roots, null);
        expect(groups.map(group => group.roots.length)).toEqual([1, 0]);
    });

    test("dirty entries show as dirty groups", () => {
        const scenes = entries();
        scenes[1].dirty = true;
        const groups = sceneGroups(scenes, NO_WORLD_SCENES, [], null);
        expect(groups.map(group => group.dirty)).toEqual([false, true, false]);
    });
});
