import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {UI_LIST_SYSTEMS, UI_PICKER_SYSTEMS, UI_TABS_SYSTEMS, UI_TOGGLE_SYSTEMS} from "@jsengine/engine/ui";
import {KEPT_CHANGES_STORAGE_KEY} from "../../model/keptChanges";
import {MemoryEditorStorage} from "../../model/memoryEditorStorage";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {openManifestDraft} from "../../model/projectManifestEdits";
import type {ManifestDraft} from "../../model/projectManifestEdits";
import {DialogTestWorld} from "./dialogTestWorld";
import {EditorAppHostLeavingSystem} from "./hostLeaving";
import {EditorAppKeptChangesSystem} from "./keptChangesRestoring";
import {EditorAppProjectSettingsSystem} from "./projectSettings";

const MANIFEST_PATH = "jsengine.project.json";
const MANIFEST = JSON.stringify({name: "Game", startScene: null});
const RENAMED = "Renamed game";
const STORAGE_FAILURE = "the disk is full";

class FullStorage extends MemoryEditorStorage {
    public override write(key: string, value: string): void {
        if (key === KEPT_CHANGES_STORAGE_KEY) throw new Error(STORAGE_FAILURE);
        super.write(key, value);
    }
}

const apps: DialogTestWorld[] = [];

afterEach(() => {
    for (const app of apps.splice(0)) app.dispose();
});

function renamed(): ManifestDraft {
    const opened = openManifestDraft(MANIFEST);
    if (!("draft" in opened)) throw new Error("the manifest did not open");
    return {...opened.draft, name: RENAMED};
}

async function openedPage(files: MemoryProjectTree, storage: MemoryEditorStorage) {
    const platform = new MemoryPlatform();
    const app = new DialogTestWorld(platform, [...UI_TOGGLE_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_PICKER_SYSTEMS, ...UI_TABS_SYSTEMS, EditorAppHostLeavingSystem, EditorAppKeptChangesSystem, EditorAppProjectSettingsSystem]);
    apps.push(app);
    app.project.storage = storage;
    await app.openWorkspace(files);
    await app.settle();
    return {app, platform};
}

async function pageWithUnsavedSettings(files: MemoryProjectTree, storage: MemoryEditorStorage) {
    await files.write(MANIFEST_PATH, MANIFEST);
    const page = await openedPage(files, storage);
    page.app.project.dialogs.request("projectSettings");
    await page.app.settle();
    page.app.project.projectSettings!.setManifestDraft(renamed());
    await page.app.settle();
    return page;
}

describe("unsaved changes over a reload the host has to make", () => {
    test("they are kept, the page may then go without asking, and the next page has them back unsaved", async () => {
        const files = new MemoryProjectTree(), storage = new MemoryEditorStorage(), before = await pageWithUnsavedSettings(files, storage);
        expect(before.platform.leaveConfirmations).toEqual(["confirm"]);
        await before.platform.reloadHolds.settledOrUndefined();
        await before.app.settle();
        expect(before.platform.leaveConfirmations).toEqual(["confirm", "allow"]);
        const after = await openedPage(files, storage), settings = after.app.project.projectSettings!;
        expect([settings.manifest?.kind === "loaded" && settings.manifest.draft.name, settings.dirty, after.platform.leaveConfirmations, files.text(MANIFEST_PATH)]).toEqual([RENAMED, true, ["confirm"], MANIFEST]);
        expect((await openedPage(files, storage)).app.project.projectSettings).toBe(undefined);
    });

    test("when they cannot be kept the page still asks before it goes", async () => {
        const {app, platform} = await pageWithUnsavedSettings(new MemoryProjectTree(), new FullStorage());
        await platform.reloadHolds.settledOrUndefined();
        await app.settle();
        expect(platform.leaveConfirmations).toEqual(["confirm"]);
        expect(app.project.console.log.entries.some(entry => entry.text.includes(STORAGE_FAILURE))).toBe(true);
    });

    test("with nothing unsaved nothing is kept", async () => {
        const files = new MemoryProjectTree(), storage = new MemoryEditorStorage();
        await files.write(MANIFEST_PATH, MANIFEST);
        const {platform} = await openedPage(files, storage);
        await platform.reloadHolds.settledOrUndefined();
        expect(storage.read(KEPT_CHANGES_STORAGE_KEY)).toBe("{}");
    });
});
