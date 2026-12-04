import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {TextColor} from "@jsengine/engine/rendering";
import {UiListSelection} from "@jsengine/engine/ui";
import {FakeInspectedWorld} from "../../model/fakeInspectedWorld";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {INITIAL_STATE_LABEL} from "../../model/undoHistoryRows";
import {openFakeWorkspace} from "./appTestWorkspace";
import {CELLS_APP_LOOK} from "./cellsAppLook";
import {HistoryTestWorld} from "./historyTestHarness";

const RENAME = "Rename";
const FIRST_NAME = "first";
const SECOND_NAME = "second";
const ORIGINAL_NAME = "box";

const worlds: HistoryTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.dispose();
});

async function renamedTwice() {
    const history = new HistoryTestWorld(new MemoryPlatform());
    worlds.push(history);
    const editorWorld = new FakeInspectedWorld();
    const box = editorWorld.addInspected(ORIGINAL_NAME, []);
    openFakeWorkspace(history.project, editorWorld.client, new MemoryProjectTree());
    await history.settle();
    const workspace = history.project.workspace!;
    await workspace.rename(box, FIRST_NAME);
    await workspace.rename(box, SECOND_NAME);
    await history.settle();
    return {history, editorWorld, box, workspace};
}

describe("the editor app's History panel", () => {
    test("lists the initial state and every step, with the current step selected", async () => {
        const {history} = await renamedTwice();
        expect(history.shownRows().map(row => row.label)).toEqual([INITIAL_STATE_LABEL, RENAME, RENAME]);
        expect(history.component(history.list, UiListSelection).selected).toEqual([2]);
    });

    test("a click on an earlier step undoes back to it and dims the undone steps; a later step redoes", async () => {
        const {history, editorWorld, box} = await renamedTwice();
        await history.clickRow(1);
        await history.settle();
        expect(editorWorld.nameOf(box)).toBe(FIRST_NAME);
        expect(history.shownRows().map(row => row.text.foreground)).toEqual([TextColor.DEFAULT, TextColor.DEFAULT, CELLS_APP_LOOK.note]);
        await history.clickRow(0);
        await history.settle();
        expect(editorWorld.nameOf(box)).toBe(ORIGINAL_NAME);
        await history.clickRow(2);
        await history.settle();
        expect(editorWorld.nameOf(box)).toBe(SECOND_NAME);
        expect(history.component(history.list, UiListSelection).selected).toEqual([2]);
    });

    test("in play mode a click leaves the history where it is and keeps the current step selected", async () => {
        const {history, editorWorld, box, workspace} = await renamedTwice();
        workspace.mode = "play";
        await history.clickRow(0);
        await history.settle();
        expect(editorWorld.nameOf(box)).toBe(SECOND_NAME);
        expect(history.component(history.list, UiListSelection).selected).toEqual([2]);
    });
});
