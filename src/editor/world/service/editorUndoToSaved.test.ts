import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {MAX_UNDO_ENTRIES} from "../../model/undoStack";
import {ask, disposeEditorWorlds, LEVEL_PATH, OTHER_PATH} from "./editorServiceTestHarness";
import {componentOf, entityNamed, LEVER_START, MOVED_ONCE, moveTo, openedPage, OTHER_TEXT, savedText, seeEdits} from "./linkedSceneTestHarness";

const POSITION = "LocalPosition";
const NOTES_PATH = "notes.txt";
const MOVED_TWICE: readonly number[] = [4, 0, 0];

afterEach(disposeEditorWorlds);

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

    test("undoing compares the scene with the saved one only where the scene was still unchanged", async () => {
        const page = await openedPage();
        const {scenes} = page.workspace;
        const {client} = page.harnessed;
        const send = client.request.bind(client);
        let writtenOut = 0;
        client.request = request => {
            if (request.op === "saveScene") writtenOut++;
            return send(request);
        };
        await moveTo(page, "Lever", LEVER_START, MOVED_ONCE);
        await moveTo(page, "Lever", MOVED_ONCE, MOVED_TWICE);
        await page.workspace.rename(await entityNamed(page, "Door"), "Gate");
        await seeEdits(page);
        const seen: (readonly [number, boolean])[] = [];
        for (const depth of [2, 1, 0, 1, 2, 3, 0]) {
            await page.workspace.jumpToHistory(depth);
            seen.push([writtenOut, scenes.dirty]);
        }
        expect(seen).toEqual([[0, true], [0, true], [1, false], [1, true], [1, true], [1, true], [2, false]]);
    });

    test("edits made before the entity list is read again are unmarked step by step, past an edit of a file", async () => {
        const page = await openedPage();
        const {scenes} = page.workspace;
        await page.files.write(NOTES_PATH, "before");
        await scenes.openSceneAdditive(OTHER_PATH);
        const [lever, elsewhere] = [await entityNamed(page, "Lever"), await entityNamed(page, "Elsewhere")];
        await page.workspace.rename(lever, "Handle");
        await page.workspace.editProjectFile(NOTES_PATH, "Edit notes", () => "after");
        await page.workspace.rename(elsewhere, "Nowhere");
        const marks: boolean[][] = [];
        for (const depth of [2, 1, 0]) {
            await page.workspace.jumpToHistory(depth);
            await seeEdits(page);
            marks.push(scenes.activeTab.scenes.map(entry => entry.dirty));
        }
        expect(marks).toEqual([[true, false], [true, false], [false, false]]);
    });

    test("a new entity is unmarked when undone right after a save", async () => {
        const page = await openedPage();
        const {scenes} = page.workspace;
        await page.workspace.rename(await entityNamed(page, "Lever"), "Handle");
        expect(await scenes.save()).toBe(true);
        await page.workspace.createEmpty(null);
        expect(scenes.dirty).toBe(true);
        await page.workspace.undoLast();
        expect(scenes.dirty).toBe(false);
    });

    test("a history that dropped its oldest steps still unmarks the scene at the step it was saved at", async () => {
        const page = await openedPage();
        const {scenes} = page.workspace;
        const lever = await entityNamed(page, "Lever");
        await page.workspace.rename(lever, "Saved");
        expect(await scenes.save()).toBe(true);
        for (let step = 0; step < MAX_UNDO_ENTRIES; step++) await page.workspace.rename(lever, `Lever ${step}`);
        await page.workspace.jumpToHistory(0);
        expect([page.workspace.undo.canUndo, scenes.dirty]).toEqual([false, false]);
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
