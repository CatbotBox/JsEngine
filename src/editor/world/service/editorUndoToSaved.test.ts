import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {Component, Resource} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {NULL_ENTITY} from "../../../engine/core/entity";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {componentSchema, resourceSchema, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../../engine/scene";
import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene";
import type {EditorSession} from "../../model/editorSession";
import {EditorWorkspace} from "../../model/editorWorkspace";
import {memoryWorkspaceServices} from "../../model/editorWorkspaceTestHarness";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {HOLDS_NO_ENTITIES} from "../../model/undoStack";
import {ask, byName, disposeEditorWorlds, editorWorld, fieldsOf} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const LEVEL_PATH = "scenes/level.scene.json";
const OTHER_PATH = "scenes/other.scene.json";
const POSITION = "LocalPosition";
const XYZ = "xyz";
const LEVEL_ID = 1, DOOR_ID = 2, HINGE_ID = 3, LEVER_ID = 4, GUARD_ID = 5;
const SCENE_START: readonly number[] = [0.1, 0.7, 0];
const LEVER_START: readonly number[] = [2, -4, 0];
const MOVED_ONCE: readonly number[] = [3, 0, 0];
const MOVED_TWICE: readonly number[] = [4, 0, 0];

class Lever extends Component {
    public static readonly schema = componentSchema(Lever, "Lever").entity("opens").number("force").build();

    public opens: Entity = NULL_ENTITY;
    public force = 1;
}

class Guard extends Component {
    public static readonly schema = componentSchema(Guard, "Guard").entity("watches", {nullable: false}).list("posts", {kind: "entity", nullable: true}).number("sight").build();

    public watches: Entity = NULL_ENTITY;
    public posts: Entity[] = [];
    public sight = 1;
}

class Goal extends Resource {
    public static readonly schema = resourceSchema(Goal, "Goal").entity("target").build();

    public target: Entity = NULL_ENTITY;
}

function sceneText(entities: readonly SceneJsonObject[], resources?: SceneJsonObject): string {
    return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [...entities], ...(resources === undefined ? {} : {resources})});
}

const LEVEL_TEXT = sceneText([
    {id: LEVEL_ID, name: "Level", enabled: true, components: {LocalPosition: {xyz: [...SCENE_START]}, LocalRotation: {xyzw: [0, 0, 0.25881904, 0.9659258]}, LocalScale: {xyz: [1.3, 0.7, 1]}}},
    {id: DOOR_ID, name: "Door", enabled: true, components: {LocalPosition: {xyz: [1, 0, 0]}, Parent: {entity: LEVEL_ID}, Lever: {opens: GUARD_ID, force: 2}}},
    {id: HINGE_ID, name: "Hinge", enabled: true, components: {LocalPosition: {xyz: [0, 1, 0]}, Parent: {entity: DOOR_ID}}},
    {id: LEVER_ID, name: "Lever", enabled: true, components: {LocalPosition: {xyz: [...LEVER_START]}, Lever: {opens: HINGE_ID, force: 5}}},
    {id: GUARD_ID, name: "Guard", enabled: true, components: {LocalPosition: {xyz: [5, 0, 0]}, Guard: {watches: LEVER_ID, posts: [DOOR_ID, LEVEL_ID, null, HINGE_ID], sight: 9}}},
], {Goal: {target: DOOR_ID}});

const OTHER_TEXT = sceneText([{id: LEVEL_ID, name: "Elsewhere", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}}]);

interface Page {
    readonly harnessed: Harnessed;
    readonly files: MemoryProjectTree;
    readonly workspace: EditorWorkspace;
}

const opened: EditorWorkspace[] = [];

afterEach(() => {
    for (const workspace of opened.splice(0)) workspace.stop();
    disposeEditorWorlds();
});

async function openedPage(startScene: string | null = LEVEL_PATH): Promise<Page> {
    const harnessed = editorWorld(undefined, {
        register: registry => {
            registry.registerComponentClass(Lever);
            registry.registerComponentClass(Guard);
            registry.registerResourceClass(Goal);
        },
    });
    const files = new MemoryProjectTree();
    await files.write(PROJECT_MANIFEST_FILE, JSON.stringify(startScene === null ? {name: "Game"} : {name: "Game", startScene}));
    await files.write(LEVEL_PATH, LEVEL_TEXT);
    await files.write(OTHER_PATH, OTHER_TEXT);
    const session: EditorSession = {client: harnessed.client, events: {onEvent: () => () => undefined}, files, project: {name: "Game", startScene}};
    const workspace = new EditorWorkspace(session, memoryWorkspaceServices());
    opened.push(workspace);
    await workspace.loadSchemas();
    await workspace.scenes.openStartScene();
    return {harnessed, files, workspace};
}

async function entityNamed(page: Page, name: string): Promise<Entity> {
    return byName((await ask(page.harnessed, {op: "listEntities"})).entities, name)!.entity;
}

async function componentOf(page: Page, name: string, typeName: string): Promise<{readonly [key: string]: unknown} | undefined> {
    return fieldsOf(await ask(page.harnessed, {op: "getEntity", entity: await entityNamed(page, name)}), typeName);
}

async function moveTo(page: Page, name: string, before: readonly number[], after: readonly number[]): Promise<void> {
    const entity = await entityNamed(page, name);
    await page.workspace.setFields([{entity, typeName: POSITION, key: XYZ, before: [...before], after: [...after] as SceneJsonValue, entityShape: HOLDS_NO_ENTITIES}], "Move");
    await seeEdits(page);
}

async function seeEdits(page: Page): Promise<void> {
    page.workspace.scenes.acceptListing(await ask(page.harnessed, {op: "listEntities"}));
}

async function savedText(page: Page): Promise<string> {
    const {main} = page.workspace.scenes.activeTab;
    return (await ask(page.harnessed, {op: "saveScene", scene: {id: main!.sceneId!, path: main!.path}})).sceneText;
}

describe("undoing back to the saved scene", () => {
    test("a scene loses its changed mark once every edit is undone, and gets it back on redo", async () => {
        const page = await openedPage();
        const {scenes} = page.workspace;
        await moveTo(page, "Lever", LEVER_START, MOVED_ONCE);
        await page.workspace.rename(await entityNamed(page, "Door"), "Gate");
        await seeEdits(page);
        expect(scenes.activeTab.label).toBe("level *");
        await page.workspace.undoLast();
        expect(scenes.dirty).toBe(true);
        await page.workspace.undoLast();
        expect([scenes.dirty, scenes.activeTab.label]).toEqual([false, "level"]);
        await seeEdits(page);
        expect(scenes.dirty).toBe(false);
        await page.workspace.redoLast();
        expect(scenes.dirty).toBe(true);
    });

    test("after a save in the middle of the history only the saved step is unmarked", async () => {
        const page = await openedPage();
        const {scenes} = page.workspace;
        await moveTo(page, "Lever", LEVER_START, MOVED_ONCE);
        expect(await scenes.save()).toBe(true);
        await moveTo(page, "Lever", MOVED_ONCE, MOVED_TWICE);
        const marks: boolean[] = [];
        for (const depth of [2, 1, 0, 1, 2]) {
            await page.workspace.jumpToHistory(depth);
            marks.push(scenes.dirty);
        }
        expect(marks).toEqual([true, false, true, false, true]);
    });

    test("scenes sharing a tab are unmarked one by one", async () => {
        const page = await openedPage();
        const {scenes} = page.workspace;
        await scenes.openSceneAdditive(OTHER_PATH);
        const marks = () => scenes.activeTab.scenes.map(entry => entry.dirty);
        await moveTo(page, "Lever", LEVER_START, MOVED_ONCE);
        await moveTo(page, "Elsewhere", [0, 0, 0], MOVED_ONCE);
        expect(marks()).toEqual([true, true]);
        await page.workspace.undoLast();
        expect(marks()).toEqual([true, false]);
        await page.workspace.undoLast();
        expect(marks()).toEqual([false, false]);
    });

    test("the mark also goes in a tab that was left and opened again, and in a new scene that has no file", async () => {
        const page = await openedPage();
        const {scenes} = page.workspace;
        const level = scenes.activeTab;
        await moveTo(page, "Lever", LEVER_START, MOVED_ONCE);
        await scenes.openScene(OTHER_PATH);
        await scenes.activate(level);
        expect(level.dirty).toBe(true);
        await page.workspace.undoLast();
        expect(level.dirty).toBe(false);

        const untitled = await openedPage(null);
        await untitled.workspace.createEmpty(null);
        await seeEdits(untitled);
        expect(untitled.workspace.scenes.activeTab.replaceable).toBe(false);
        await untitled.workspace.undoLast();
        expect([untitled.workspace.scenes.dirty, untitled.workspace.scenes.activeTab.replaceable]).toEqual([false, true]);
    });

    test("a tab left right after an edit is still marked as changed", async () => {
        const page = await openedPage(), {workspace} = page, {scenes} = workspace;
        await workspace.rename(await entityNamed(page, "Door"), "Gate");
        await scenes.openScene(OTHER_PATH);
        expect(scenes.tabs.tabs.map(tab => tab.dirty)).toEqual([true, false]);
    });

    test("the mark stays while the file is not what the scene was loaded from", async () => {
        const deleted = await openedPage();
        deleted.workspace.scenes.pathDeleted(LEVEL_PATH);
        await moveTo(deleted, "Lever", LEVER_START, MOVED_ONCE);
        await deleted.workspace.undoLast();
        expect(deleted.workspace.scenes.dirty).toBe(true);

        const changedOnDisk = await openedPage();
        await moveTo(changedOnDisk, "Lever", LEVER_START, MOVED_ONCE);
        await changedOnDisk.files.write(LEVEL_PATH, OTHER_TEXT);
        await changedOnDisk.workspace.scenes.fileChangedOnDisk(LEVEL_PATH);
        await changedOnDisk.workspace.undoLast();
        expect(changedOnDisk.workspace.scenes.dirty).toBe(true);
    });

    test("undoing a delete brings back the links to and from the deleted entities, also in required fields, lists and resources", async () => {
        const page = await openedPage();
        const before = await savedText(page);
        for (const name of ["Door", "Lever", "Guard", "Level"]) {
            await page.workspace.destroy([await entityNamed(page, name)]);
            expect(await savedText(page)).not.toBe(before);
            await page.workspace.undoLast();
            const [door, hinge, lever, guard, level] = await Promise.all(["Door", "Hinge", "Lever", "Guard", "Level"].map(other => entityNamed(page, other)));
            expect(await componentOf(page, "Door", "Lever")).toEqual({opens: guard, force: 2});
            expect(await componentOf(page, "Lever", "Lever")).toEqual({opens: hinge, force: 5});
            expect(await componentOf(page, "Guard", "Guard")).toEqual({watches: lever, posts: [door, level, null, hinge], sight: 9});
            expect((await ask(page.harnessed, {op: "getResource", typeName: "Goal"})).fields).toEqual({target: door});
            expect(page.workspace.scenes.dirty).toBe(false);
        }
    });

    test("deleting linked entities together and undoing, redoing and undoing again keeps their links", async () => {
        const page = await openedPage();
        await page.workspace.destroy([await entityNamed(page, "Lever"), await entityNamed(page, "Guard"), await entityNamed(page, "Level")]);
        await page.workspace.undoLast();
        expect(page.workspace.scenes.dirty).toBe(false);
        await page.workspace.redoLast();
        await page.workspace.undoLast();
        expect(page.workspace.scenes.dirty).toBe(false);
        expect((await componentOf(page, "Guard", "Guard"))?.watches).toBe(await entityNamed(page, "Lever"));
    });

    test("a link somebody changed after the delete keeps its new value when the delete is undone", async () => {
        const page = await openedPage();
        await page.workspace.destroy([await entityNamed(page, "Door")]);
        const guard = await entityNamed(page, "Guard");
        await ask(page.harnessed, {op: "setField", entity: await entityNamed(page, "Lever"), typeName: "Lever", key: "opens", value: guard});
        await page.workspace.undoLast();
        expect((await componentOf(page, "Lever", "Lever"))?.opens).toBe(guard);
        expect((await componentOf(page, "Door", "Lever"))?.opens).toBe(guard);
        expect(page.workspace.scenes.dirty).toBe(true);
    });

    test("undoing a reparent under a turned and scaled entity restores the transform exactly", async () => {
        const page = await openedPage();
        const [level, lever, door] = await Promise.all(["Level", "Lever", "Door"].map(name => entityNamed(page, name)));
        await page.workspace.reparent([lever, door], {parent: level, before: null});
        await page.workspace.reparent([door], {parent: null, before: null});
        await seeEdits(page);
        expect((await componentOf(page, "Lever", POSITION))?.xyz).not.toEqual([...LEVER_START]);
        const reparented = await savedText(page);
        await page.workspace.jumpToHistory(0);
        expect(await componentOf(page, "Lever", POSITION)).toEqual({xyz: [...LEVER_START]});
        expect(page.workspace.scenes.dirty).toBe(false);
        await page.workspace.jumpToHistory(2);
        expect(JSON.parse(await savedText(page))).toEqual(JSON.parse(reparented));
    });
});
