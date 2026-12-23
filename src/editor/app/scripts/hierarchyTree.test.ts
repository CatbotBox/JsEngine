import {describe, expect, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import type {EditorEntitySummary} from "../../editorProtocol";
import type {CollabMember} from "../../project/collabProtocol";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {SceneEntry} from "../../model/sceneTabs";
import {EditorAppHierarchyTree, isEntityKey} from "./hierarchyTree";
import {START_SCENE_SUFFIX} from "./hierarchyTreeShape";
import {DISABLED_PREFAB_COLOR, PREFAB_COLOR} from "./prefabColor";

const VIEW = 99 as Entity;
const MAIN_ID = 1;
const LEVEL_ID = 2;
const HERO = 10 as Entity;
const HAT = 11 as Entity;
const DOOR = 12 as Entity;
const MAIN_PATH = "scenes/main.scene.json";
const LEVEL_PATH = "scenes/level.scene.json";
const MAIN_ENTRY_KEY = 0;
const LEVEL_ENTRY_KEY = 1;
const FIRST_SIBLING = 0;
const NO_START_SUFFIX = "";
const HAT_RECORD = 2;
const BEN_COLOR = 0xF76B15;
const DOOR_PREFAB_PATH = "prefabs/door.prefab.json";
const DIMMED = TextColor.packedRgb(0x8a94a3);

interface FakeScenes {
    entities: readonly EditorEntitySummary[];
    entries: SceneEntry[];
    worldScenes: {readonly scenes: readonly []; readonly activeSceneId: number};
}

function summary(entity: Entity, name: string | null, parent: Entity | null, sceneId: number, componentTypeNames: readonly string[] = []): EditorEntitySummary {
    return {entity, recordId: null, name, enabled: true, parent, siblingIndex: FIRST_SIBLING, prefabSourcePath: null, componentTypeNames, sceneId};
}

function workspaceOf(scenes: FakeScenes): EditorWorkspace {
    return {
        get entities() { return scenes.entities; },
        scenes: {
            startScene: MAIN_PATH,
            get worldScenes() { return scenes.worldScenes; },
            get activeTab() { return {scenes: scenes.entries}; },
        },
    } as unknown as EditorWorkspace;
}

function fixture(): FakeScenes {
    return {
        entities: [summary(HERO, "hero", null, MAIN_ID), summary(HAT, "hat", HERO, MAIN_ID, ["Sprite"]), summary(DOOR, null, null, LEVEL_ID)],
        entries: [{key: MAIN_ENTRY_KEY, sceneId: MAIN_ID, path: MAIN_PATH, loaded: true, dirty: true, savedContentOrUnknown: undefined, savedAt: new Set()}, {key: LEVEL_ENTRY_KEY, sceneId: LEVEL_ID, path: LEVEL_PATH, loaded: true, dirty: false, savedContentOrUnknown: undefined, savedAt: new Set()}],
        worldScenes: {scenes: [], activeSceneId: MAIN_ID},
    };
}

function labelsUnder(tree: EditorAppHierarchyTree, keys: readonly (string | number)[]): string[] {
    return keys.flatMap(key => [tree.labelOf(VIEW, key), ...labelsUnder(tree, tree.childrenOf(VIEW, key)).map(label => `-${label}`)]);
}

describe("EditorAppHierarchyTree (the Hierarchy panel's tree over the workspace)", () => {
    test("roots are the loaded scenes with their dirty marks and start badge, holding each scene's entity tree", () => {
        const tree = new EditorAppHierarchyTree();
        tree.show(workspaceOf(fixture()), START_SCENE_SUFFIX);
        expect(labelsUnder(tree, tree.rootsOf())).toEqual(["main * (start)", "-hero", "--hat", "level", `-Entity ${DOOR}`]);
        expect(tree.rootsOf().every(key => !isEntityKey(key))).toBe(true);
        expect([tree.summaryOf(HAT)?.parent, tree.groupOf(tree.rootsOf()[1])?.sceneId]).toEqual([HERO, LEVEL_ID]);
    });

    test("its version moves only when what the rows show changed, not on every listing", () => {
        const tree = new EditorAppHierarchyTree();
        const scenes = fixture();
        const workspace = workspaceOf(scenes);
        tree.show(workspace, START_SCENE_SUFFIX);
        const shown = tree.versionOf();
        scenes.entities = scenes.entities.map(entry => ({...entry}));
        tree.show(workspace, START_SCENE_SUFFIX);
        expect(tree.versionOf()).toBe(shown);
        scenes.entities = scenes.entities.map(entry => entry.entity === HAT ? {...entry, name: "cap"} : entry);
        tree.show(workspace, START_SCENE_SUFFIX);
        expect([tree.versionOf(), tree.labelOf(VIEW, HAT)]).toEqual([shown + 1, "cap"]);
        scenes.entries[1].loaded = false;
        tree.show(workspace, START_SCENE_SUFFIX);
        expect([tree.versionOf(), tree.labelOf(VIEW, tree.rootsOf()[1]), tree.childrenOf(VIEW, tree.rootsOf()[1])]).toEqual([shown + 2, "level (not loaded)", []]);
    });

    test("without a start suffix the start scene's row is its plain label, and switching the suffix relabels it", () => {
        const tree = new EditorAppHierarchyTree();
        const workspace = workspaceOf(fixture());
        tree.show(workspace, NO_START_SUFFIX);
        const shown = tree.versionOf();
        expect(tree.labelOf(VIEW, tree.rootsOf()[0])).toBe("main *");
        tree.show(workspace, START_SCENE_SUFFIX);
        expect([tree.versionOf(), tree.labelOf(VIEW, tree.rootsOf()[0])]).toEqual([shown + 1, "main * (start)"]);
    });

    test("search matches entity labels and t: component filters through the shared hierarchy search, never scene rows", () => {
        const tree = new EditorAppHierarchyTree();
        tree.show(workspaceOf(fixture()), START_SCENE_SUFFIX);
        expect([HERO, HAT, DOOR].filter(entity => tree.matches(VIEW, entity, "ha"))).toEqual([HAT]);
        expect([HERO, HAT, DOOR].filter(entity => tree.matches(VIEW, entity, "t:spr"))).toEqual([HAT]);
        expect([HERO, HAT, DOOR].filter(entity => tree.matches(VIEW, entity, `entity ${DOOR}`))).toEqual([DOOR]);
        expect(tree.rootsOf().some(key => tree.matches(VIEW, key, "main"))).toBe(false);
    });

    test("it serves only the views it was given", () => {
        const tree = new EditorAppHierarchyTree();
        expect(tree.sourcesTreeOf(VIEW)).toBe(false);
        tree.views = new Set([VIEW]);
        expect(tree.sourcesTreeOf(VIEW)).toBe(true);
    });

    test("rows another collaborator selected carry that collaborator's initial over their colour", () => {
        const tree = new EditorAppHierarchyTree();
        const scenes = fixture();
        scenes.entities = scenes.entities.map(entry => ({...entry, recordId: entry.entity === HAT ? HAT_RECORD : null}));
        let members: readonly CollabMember[] = [];
        const collaboration = {
            get members() { return members; },
            selectorsOf: (path: string, recordId: number) => members.filter(member => member.selection.some(ref => ref.path === path && ref.recordId === recordId)),
        };
        (scenes as {worldScenes: unknown}).worldScenes = {scenes: [{id: MAIN_ID, path: MAIN_PATH}], activeSceneId: MAIN_ID};
        const workspace = Object.assign(workspaceOf(scenes), {collaboration});
        tree.show(workspace, START_SCENE_SUFFIX);
        const shown = tree.versionOf();
        expect(tree.badgeOf(VIEW, HAT)).toBeUndefined();
        members = [{id: 2, name: "ben", color: BEN_COLOR, role: "editor", activeScene: MAIN_PATH, selection: [{path: MAIN_PATH, recordId: HAT_RECORD}]}];
        tree.show(workspace, START_SCENE_SUFFIX);
        expect([tree.versionOf(), tree.badgeOf(VIEW, HAT)?.text, tree.badgeOf(VIEW, HAT)?.background, tree.badgeOf(VIEW, HERO)]).toEqual([shown + 1, "B", TextColor.packedRgb(BEN_COLOR), undefined]);
    });

    test("a disabled entity's row is dimmed, a prefab instance's row takes the prefab colour, and both change with the entity", () => {
        const scenes = fixture(), workspace = workspaceOf(scenes), tree = new EditorAppHierarchyTree();
        const [hero, hat, door] = scenes.entities;
        const colors = (): TextColor[] => [HERO, HAT, DOOR].map(entity => tree.foregroundOf(VIEW, entity));
        scenes.entities = [hero, {...hat, enabled: false}, {...door, prefabSourcePath: DOOR_PREFAB_PATH}];
        tree.show(workspace, START_SCENE_SUFFIX, DIMMED);
        const version = tree.versionOf();
        expect([...colors(), tree.foregroundOf(VIEW, tree.rootsOf()[0])]).toEqual([TextColor.DEFAULT, DIMMED, PREFAB_COLOR, TextColor.DEFAULT]);
        scenes.entities = [hero, hat, {...door, prefabSourcePath: DOOR_PREFAB_PATH, enabled: false}];
        tree.show(workspace, START_SCENE_SUFFIX, DIMMED);
        expect([...colors(), tree.versionOf() > version]).toEqual([TextColor.DEFAULT, TextColor.DEFAULT, DISABLED_PREFAB_COLOR, true]);
    });
});
