import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import type {Entity} from "../../../engine/core";
import {sceneContentOf} from "../../model/sceneContent";
import type {SceneContent} from "../../model/sceneContent";
import {ask, childrenOf, failureOf, fieldsOf} from "./editorServiceTestHarness";
import {componentOf, disposePages, entityNamed, openedPage, OTHER_PATH, savedText} from "./linkedSceneTestHarness";
import type {Page} from "./linkedSceneTestHarness";

const PREFABS = "prefabs";
const DOOR_PREFAB = "prefabs/Door.prefab.json";
const GUARD_PREFAB = "prefabs/Guard.prefab.json";

afterEach(disposePages);

function named(page: Page, ...names: readonly string[]): Promise<Entity[]> {
    return Promise.all(names.map(name => entityNamed(page, name)));
}

async function fieldsIn(page: Page, entity: Entity, typeName: string): Promise<{readonly [key: string]: unknown} | undefined> {
    return fieldsOf(await ask(page.harnessed, {op: "getEntity", entity}), typeName);
}

async function savedContent(page: Page): Promise<SceneContent> {
    return await sceneContentOf(await savedText(page));
}

async function rootNames(page: Page): Promise<(string | null)[]> {
    const {entities} = await ask(page.harnessed, {op: "listEntities"});
    return entities.filter(summary => summary.parent === null).sort((a, b) => a.siblingIndex - b.siblingIndex).map(summary => summary.name);
}

function warningsOf(page: Page): string[] {
    return page.workspace.consoleLog.entries.filter(entry => entry.level === "warn").map(entry => entry.text);
}

describe("duplicating entities", () => {
    test("copies the topmost selected subtrees right after each original, names kept", async () => {
        const page = await openedPage(), {workspace} = page;
        const [level, door, hinge, guard, lever] = await named(page, "Level", "Door", "Hinge", "Guard", "Lever");
        await workspace.duplicate([hinge, guard, door, lever]);
        const [guardCopy, doorCopy, leverCopy] = workspace.selection;
        expect(workspace.selection.length).toBe(3);
        expect(await rootNames(page)).toEqual(["Level", "Lever", "Lever", "Guard", "Guard"]);
        expect(childrenOf(page.harnessed.world, level)).toEqual([door, doorCopy]);
        expect(childrenOf(page.harnessed.world, doorCopy).map(child => page.harnessed.world.entityManager.nameOf(child))).toEqual(["Hinge"]);
        expect((await ask(page.harnessed, {op: "getEntity", entity: guardCopy})).siblingIndex).toBe(4);
        expect(await fieldsIn(page, leverCopy, "LocalPosition")).toEqual(await fieldsIn(page, lever, "LocalPosition"));
    });

    test("a copy keeps its links to entities outside, also in required fields and lists, and undo and redo keep them", async () => {
        const page = await openedPage(), {workspace} = page;
        const [level, door, hinge, lever, guard] = await named(page, "Level", "Door", "Hinge", "Lever", "Guard");
        const before = await savedContent(page);
        await workspace.duplicate([guard]);
        expect(await fieldsIn(page, workspace.selection[0], "Guard")).toEqual({watches: lever, posts: [door, level, null, hinge], sight: 9});
        await workspace.duplicate([door]);
        expect(await fieldsIn(page, workspace.selection[0], "Lever")).toEqual({opens: guard, force: 2});
        expect(await componentOf(page, "Lever", "Lever")).toEqual({opens: hinge, force: 5});
        const duplicated = await savedContent(page);
        await workspace.jumpToHistory(0);
        expect([await savedContent(page), workspace.scenes.dirty]).toEqual([before, false]);
        await workspace.jumpToHistory(2);
        expect(await savedContent(page)).toBe(duplicated);
        expect(warningsOf(page)).toEqual([]);
    });

    test("links between entities duplicated together point at the copies", async () => {
        const page = await openedPage(), {workspace} = page;
        const [level, door, lever, guard] = await named(page, "Level", "Door", "Lever", "Guard");
        await workspace.duplicate([door, lever, guard]);
        const [doorCopy, leverCopy, guardCopy] = workspace.selection;
        const [hingeCopy] = childrenOf(page.harnessed.world, doorCopy);
        expect(await fieldsIn(page, doorCopy, "Lever")).toEqual({opens: guardCopy, force: 2});
        expect(await fieldsIn(page, leverCopy, "Lever")).toEqual({opens: hingeCopy, force: 5});
        expect(await fieldsIn(page, guardCopy, "Guard")).toEqual({watches: leverCopy, posts: [doorCopy, level, null, hingeCopy], sight: 9});
        expect(await fieldsIn(page, door, "Lever")).toEqual({opens: guard, force: 2});
    });
});

describe("copying and pasting entities", () => {
    test("a paste in the same scene keeps the links to entities outside the copy, however often and also after undoing a delete", async () => {
        const page = await openedPage(), {workspace} = page;
        const [level, lever, guard] = await named(page, "Level", "Lever", "Guard");
        await workspace.copy([lever, guard]);
        for (const _ of [1, 2]) {
            await workspace.paste();
            const [leverCopy, guardCopy] = workspace.selection;
            const [door, hinge] = await named(page, "Door", "Hinge");
            expect(await fieldsIn(page, leverCopy, "Lever")).toEqual({opens: hinge, force: 5});
            expect(await fieldsIn(page, guardCopy, "Guard")).toEqual({watches: leverCopy, posts: [door, level, null, hinge], sight: 9});
            await workspace.undoLast();
            await workspace.destroy([door]);
            await workspace.undoLast();
            expect(workspace.scenes.dirty).toBe(false);
        }
        expect(warningsOf(page)).toEqual([]);
    });

    test("links to entities deleted since the copy are left out with a warning", async () => {
        const page = await openedPage(), {workspace} = page;
        const [level, door, lever, guard] = await named(page, "Level", "Door", "Lever", "Guard");
        await workspace.copy([lever, guard]);
        await workspace.destroy([door]);
        await workspace.paste();
        const [leverCopy, guardCopy] = workspace.selection;
        expect(await fieldsIn(page, leverCopy, "Lever")).toEqual({opens: null, force: 5});
        expect(await fieldsIn(page, guardCopy, "Guard")).toEqual({watches: leverCopy, posts: [null, level, null, null], sight: 9});
        expect(warningsOf(page)).toEqual(["Pasted without 2 links to entities that are not in this scene: Lever.opens, Guard.posts"]);
    });

    test("a paste into another tab keeps the links inside the copy and names the ones it leaves out", async () => {
        const page = await openedPage(), {workspace} = page;
        await workspace.copy(await named(page, "Level", "Lever", "Guard"));
        await workspace.scenes.openScene(OTHER_PATH);
        await workspace.paste();
        const [level, door, hinge, lever, guard] = await named(page, "Level", "Door", "Hinge", "Lever", "Guard");
        expect(await fieldsIn(page, door, "Lever")).toEqual({opens: guard, force: 2});
        expect(await fieldsIn(page, guard, "Guard")).toEqual({watches: lever, posts: [door, level, null, hinge], sight: 9});
        expect(warningsOf(page)).toEqual([]);
        await workspace.undoLast();

        const [firstTab] = workspace.scenes.tabs.tabs;
        await workspace.scenes.activate(firstTab);
        await workspace.copy(await named(page, "Lever", "Guard", "Door"));
        await workspace.scenes.openScene(OTHER_PATH);
        await workspace.paste();
        expect(warningsOf(page)).toEqual(["Pasted without 1 link to an entity that is not in this scene: Guard.posts"]);
        await workspace.undoLast();
        await workspace.scenes.activate(firstTab);
        await workspace.copy(await named(page, "Guard"));
        await workspace.scenes.openScene(OTHER_PATH);
        await workspace.paste();
        expect(await componentOf(page, "Guard", "Guard")).toBe(undefined);
        expect(warningsOf(page).slice(1)).toEqual(["Pasted without 2 links to entities that are not in this scene: Guard.watches, Guard.posts; left out too, as it needs that link: Guard"]);
    });

    test("scenes in one tab count as different scenes, and a paste goes into the scene of the selected entity", async () => {
        const page = await openedPage(), {workspace} = page;
        const [lever, hinge] = await named(page, "Lever", "Hinge");
        await workspace.scenes.openSceneAdditive(OTHER_PATH);
        const elsewhere = await entityNamed(page, "Elsewhere");
        const sceneOf = async (entity: Entity) => (await ask(page.harnessed, {op: "listEntities"})).entities.find(summary => summary.entity === entity)?.sceneId;
        await workspace.copy([lever]);
        workspace.select([lever]);
        await workspace.paste();
        expect([await sceneOf(workspace.selection[0]), await fieldsIn(page, workspace.selection[0], "Lever")]).toEqual([await sceneOf(lever), {opens: hinge, force: 5}]);
        expect(warningsOf(page)).toEqual([]);
        workspace.select([elsewhere]);
        await workspace.paste();
        expect([await sceneOf(workspace.selection[0]), await fieldsIn(page, workspace.selection[0], "Lever")]).toEqual([await sceneOf(elsewhere), {opens: null, force: 5}]);
        expect(warningsOf(page)).toEqual(["Pasted without 1 link to an entity that is not in this scene: Lever.opens"]);
    });
});

describe("links around prefab instances", () => {
    test("creating a prefab keeps the links to and from the entity and its children, and undo and redo keep them", async () => {
        const page = await openedPage(), {workspace} = page;
        const before = await savedContent(page);
        await workspace.createPrefab(await entityNamed(page, "Door"), PREFABS);
        const linked = async () => {
            const [level, door, hinge, lever, guard] = await named(page, "Level", "Door", "Hinge", "Lever", "Guard");
            expect(await fieldsIn(page, door, "Lever")).toEqual({opens: guard, force: 2});
            expect(await fieldsIn(page, lever, "Lever")).toEqual({opens: hinge, force: 5});
            expect(await fieldsIn(page, guard, "Guard")).toEqual({watches: lever, posts: [door, level, null, hinge], sight: 9});
            expect((await ask(page.harnessed, {op: "getResource", typeName: "Goal"})).fields).toEqual({target: door});
        };
        await linked();
        expect(await componentOf(page, "Door", "PrefabInstance")).toEqual({sourcePath: DOOR_PREFAB, overrides: []});
        const created = await savedContent(page);
        await workspace.undoLast();
        await linked();
        expect([await savedContent(page), workspace.scenes.dirty]).toEqual([before, false]);
        await workspace.redoLast();
        await linked();
        expect(await savedContent(page)).toBe(created);
    });

    test("a component that needs a link out of the prefab stays on the instance through apply and update", async () => {
        const page = await openedPage(), {workspace} = page;
        const [door, level, hinge, lever] = await named(page, "Door", "Level", "Hinge", "Lever");
        await workspace.createPrefab(await entityNamed(page, "Guard"), PREFABS);
        const guards = {watches: lever, posts: [door, level, null, hinge], sight: 9};
        const guard = await entityNamed(page, "Guard");
        expect([await fieldsIn(page, guard, "Guard"), await componentOf(page, "Door", "Lever")]).toEqual([guards, {opens: guard, force: 2}]);
        await workspace.applyPrefab(guard);
        expect(await fieldsIn(page, guard, "Guard")).toEqual(guards);
        await workspace.updateInstancesOf(GUARD_PREFAB);
        expect([await fieldsIn(page, guard, "Guard"), await componentOf(page, "Door", "Lever")]).toEqual([guards, {opens: guard, force: 2}]);
    });

    test("reverting an instance keeps the links to it, and undoing the revert brings its own back", async () => {
        const page = await openedPage(), {workspace} = page;
        await workspace.createPrefab(await entityNamed(page, "Guard"), PREFABS);
        const before = await savedContent(page);
        await workspace.revertPrefab(await entityNamed(page, "Guard"));
        const [guard, door] = await named(page, "Guard", "Door");
        expect([await fieldsIn(page, guard, "Guard"), await fieldsIn(page, door, "Lever")]).toEqual([undefined, {opens: guard, force: 2}]);
        await workspace.undoLast();
        expect(await savedContent(page)).toBe(before);
    });
});

describe("capturing groups of entities", () => {
    test("one request for several groups answers the same as one request per group", async () => {
        const {harnessed} = await openedPage();
        const {entities} = await ask(harnessed, {op: "listEntities"});
        const roots = entities.filter(summary => summary.parent === null).map(summary => summary.entity);
        const groups = [...roots.map(root => [root]), []];
        const together = await ask(harnessed, {op: "captureEntities", groups});
        const alone = await Promise.all(groups.map(async group => (await ask(harnessed, {op: "captureEntities", groups: [group]})).groups[0]));
        expect(together.groups).toEqual(alone);
        expect(together.groups.filter(({links}) => links.components.length > 0).length).toBeGreaterThan(1);
        expect(together.groups.some(({links}) => links.resources.length > 0)).toBe(true);
    });

    test("an entity can only be in one of the groups", async () => {
        const page = await openedPage();
        const [door, hinge] = await named(page, "Door", "Hinge");
        expect(await failureOf(ask(page.harnessed, {op: "captureEntities", groups: [[door], [hinge]]}))).toBe(`Editor request "captureEntities" failed: Entity ${hinge} is in two of the captured groups`);
    });
});
