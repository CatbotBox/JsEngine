import {MemorySaveDataStore, SaveData} from "@jsengine/engine/saveData";
import type {SaveDataStore} from "@jsengine/engine/saveData";
import {afterEach, capturedConsole, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {UI_LIST_SYSTEMS, UI_PICKER_SYSTEMS, UI_TABS_SYSTEMS, UI_TOGGLE_SYSTEMS} from "@jsengine/engine/ui";
import type {EditorSessionExtras} from "../../model/editorSession";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {openManifestDraft} from "../../model/projectManifestEdits";
import type {ManifestDraft} from "../../model/projectManifestEdits";
import {CollabRole} from "../../project/collabProtocol";
import {DialogTestWorld} from "./dialogTestWorld";
import {EditorAppHostLeavingSystem} from "./hostLeaving";
import {EditorAppKeptChangesSystem} from "./keptChangesRestoring";
import {closeEditorAppProject} from "./projectClosing";
import {EditorAppProjectSettingsSystem} from "./projectSettings";

const MANIFEST_PATH = "jsengine.project.json";
const MANIFEST = JSON.stringify({name: "Game", startScene: null});
const RENAMED = "Renamed game";
const STORAGE_FAILURE = "the disk is full";

class FullDisk extends MemorySaveDataStore {
    public override write(): Promise<void> {
        return Promise.reject(new Error(STORAGE_FAILURE));
    }
}

const apps: DialogTestWorld[] = [];

afterEach(() => {
    for (const app of apps.splice(0)) app.dispose();
});

function savedDraft(): ManifestDraft {
    const opened = openManifestDraft(MANIFEST);
    if (!("draft" in opened)) throw new Error("the manifest did not open");
    return opened.draft;
}

function renamed(): ManifestDraft {
    return {...savedDraft(), name: RENAMED};
}

async function openedPage(files: MemoryProjectTree, store: SaveDataStore, extras?: EditorSessionExtras) {
    const platform = new MemoryPlatform();
    const app = new DialogTestWorld(platform, [...UI_TOGGLE_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_PICKER_SYSTEMS, ...UI_TABS_SYSTEMS, EditorAppHostLeavingSystem, EditorAppKeptChangesSystem, EditorAppProjectSettingsSystem]);
    apps.push(app);
    const saveData = app.world.resources.insert(await SaveData.open(store));
    await app.openWorkspace(files, extras);
    await app.settle();
    return {app, platform, saveData};
}

async function pageWithUnsavedSettings(files: MemoryProjectTree, store: SaveDataStore) {
    await files.write(MANIFEST_PATH, MANIFEST);
    const page = await openedPage(files, store);
    page.app.project.dialogs.request("projectSettings");
    await page.app.settle();
    page.app.project.projectSettings!.setManifestDraft(renamed());
    await page.app.settle();
    return page;
}

function openSettingsOf(app: DialogTestWorld) {
    const settings = app.project.projectSettings;
    return [settings?.manifest?.kind === "loaded" && settings.manifest.draft.name, settings?.dirty, settings?.changedOnDisk.size];
}

describe("unsaved changes over a reload the host has to make", () => {
    test("they are kept, the page may then go without asking, and the next page has them back unsaved", async () => {
        const files = new MemoryProjectTree(), store = new MemorySaveDataStore(), before = await pageWithUnsavedSettings(files, store);
        expect(before.platform.leaveConfirmations).toEqual(["confirm"]);
        await before.platform.reloadHolds.settledOrUndefined();
        await before.app.settle();
        expect(before.platform.leaveConfirmations).toEqual(["confirm", "allow"]);
        const after = await openedPage(files, store);
        expect([openSettingsOf(after.app), after.platform.leaveConfirmations, after.app.project.prompts.pendingChoices.length, files.text(MANIFEST_PATH)]).toEqual([[RENAMED, true, 0], ["confirm"], 0, MANIFEST]);
    });

    test("when they cannot be kept the page still asks before it goes", async () => {
        await capturedConsole(async () => {
            const {app, platform} = await pageWithUnsavedSettings(new MemoryProjectTree(), new FullDisk());
            await platform.reloadHolds.settledOrUndefined();
            await app.settle();
            expect(platform.leaveConfirmations).toEqual(["confirm"]);
            expect(app.project.console.log.entries.some(entry => entry.text.includes(STORAGE_FAILURE))).toBe(true);
        });
    });

    test("with nothing unsaved nothing is kept", async () => {
        const files = new MemoryProjectTree(), store = new MemorySaveDataStore();
        await files.write(MANIFEST_PATH, MANIFEST);
        const {platform} = await openedPage(files, store);
        await platform.reloadHolds.settledOrUndefined();
        expect(store.texts.size).toBe(0);
    });
});

describe("the unsaved files other editors are told about", () => {
    test("list the project settings as long as they have changes", async () => {
        const files = new MemoryProjectTree(), {app} = await pageWithUnsavedSettings(files, new MemorySaveDataStore()), workspace = app.project.workspace!;
        expect(workspace.unsavedFiles).toEqual([MANIFEST_PATH]);
        app.project.projectSettings!.setManifestDraft(savedDraft());
        await app.settle();
        expect(workspace.unsavedFiles).toEqual([]);
    });
});

describe("unsaved changes an editor left when it ended", () => {
    async function endedWithUnsavedSettings(files: MemoryProjectTree, store: SaveDataStore): Promise<void> {
        const {app, saveData} = await pageWithUnsavedSettings(files, store);
        await app.project.changeKeeping!.check();
        await saveData.flush();
        app.project.changeKeeping!.stop();
    }

    test("the next page asks, brings them back and says when their file changed on disk", async () => {
        for (const [manifest, filesChanged] of [[MANIFEST, 0], [JSON.stringify({name: "Theirs", startScene: null}), 1]] as const) {
            const files = new MemoryProjectTree(), store = new MemorySaveDataStore();
            await endedWithUnsavedSettings(files, store);
            await files.write(MANIFEST_PATH, manifest);
            const {app} = await openedPage(files, store), [asked] = app.project.prompts.pendingChoices;
            expect([app.project.projectSettings, asked.options.message.includes(`Changed on disk since then: ${MANIFEST_PATH}.`)]).toEqual([undefined, filesChanged === 1]);
            asked.answer("all");
            await app.settle();
            expect(openSettingsOf(app)).toEqual([RENAMED, true, filesChanged]);
        }
    });

    test("a guest is offered nothing and keeps nothing", async () => {
        const files = new MemoryProjectTree(), store = new MemorySaveDataStore();
        await endedWithUnsavedSettings(files, store);
        const {app} = await openedPage(files, store, {role: CollabRole.Guest});
        expect([app.project.prompts.pendingChoices, app.project.changeKeeping]).toEqual([[], undefined]);
    });

    test("closing the project without saving forgets them", async () => {
        const files = new MemoryProjectTree(), store = new MemorySaveDataStore(), {app, saveData} = await pageWithUnsavedSettings(files, store);
        await app.project.changeKeeping!.check();
        await saveData.flush();
        expect(store.texts.size).toBe(1);
        const closing = closeEditorAppProject(app.project);
        await app.settle();
        app.project.prompts.pendingChoices[0].answer("discard");
        await closing;
        await saveData.flush();
        expect([store.texts.size, app.project.changeKeeping]).toEqual([0, undefined]);
    });
});
