import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {parseSceneDocument} from "../../../engine/scene";
import {HttpProjectFileSystem} from "../../project/httpProjectFileSystem";
import {projectApiUrl} from "../../project/projectServerApi";
import {ServerEventStream} from "../../project/serverEvents";
import {DEFAULT_ENTITY_NAME, EditorWorkspace} from "../../model/editorWorkspace";
import {RecordingEditorPrompts} from "../../model/editorWorkspaceTestHarness";
import {FAKE_PROJECT_ID, FakeProjectServer} from "../../model/fakeProjectServer";
import {FILE_CONFLICT_TITLE} from "../../model/fileConflicts";
import type {FileConflictChoice} from "../../model/fileConflicts";
import {reactToChangedFiles} from "../../model/projectFileReactions";
import {ask, byName, disposeEditorWorlds, editorWorld, entityNames, LEVEL_PATH, LEVEL_TEXT, waitUntil, workspaceOver} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const PROJECT_NAME = "Game";
const ROOT_LABEL = "game";
const RENAMED_BY_B = "Gate";
const RENAMED_BY_A = "Portal";
const EVENT_RETRY_DELAY_MS = 5;


interface Editor {
    readonly harnessed: Harnessed;
    readonly workspace: EditorWorkspace;
    readonly prompts: RecordingEditorPrompts;
}

const cleanups: (() => void)[] = [];

afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    disposeEditorWorlds();
});

function sharedProject(): FakeProjectServer {
    const server = new FakeProjectServer();
    server.files.set(PROJECT_MANIFEST_FILE, new TextEncoder().encode(JSON.stringify({name: PROJECT_NAME, startScene: LEVEL_PATH})));
    server.files.set(LEVEL_PATH, new TextEncoder().encode(LEVEL_TEXT));
    return server;
}

async function editorOn(server: FakeProjectServer): Promise<Editor> {
    const harnessed = editorWorld();
    const events = new ServerEventStream(projectApiUrl(`${FAKE_PROJECT_ID}/events`), {fetch: server.fetch, retryDelayMs: EVENT_RETRY_DELAY_MS});
    const files = new HttpProjectFileSystem({projectId: FAKE_PROJECT_ID, rootLabel: ROOT_LABEL, fetch: server.fetch, events});
    const prompts = new RecordingEditorPrompts(), workspace = workspaceOver(harnessed, {files, startScene: LEVEL_PATH, prompts});
    const stopReacting = files.onChange(change => reactToChangedFiles(workspace, change.paths));
    cleanups.push(() => {
        stopReacting();
        events.close();
    });
    await workspace.scenes.openStartScene();
    return {harnessed, workspace, prompts};
}

function savedNames(server: FakeProjectServer): (string | null | undefined)[] {
    return parseSceneDocument(server.text(LEVEL_PATH)!).entities.map(entity => entity.name);
}

async function renameDoor(editor: Editor, name: string): Promise<void> {
    const door = byName((await ask(editor.harnessed, {op: "listEntities"})).entities, "Door")!;
    await editor.workspace.rename(door.entity, name);
}

async function flush(editor: Editor): Promise<void> {
    await editor.workspace.run(async () => undefined);
}

function choosing(editor: Editor, choice: FileConflictChoice | undefined): void {
    editor.prompts.choiceAnswer = choice;
}

describe("two editors on one project", () => {
    test("A's save reloads B's clean tab in place, keeping B's selection where the entity still exists, and never reloads A", async () => {
        const server = sharedProject();
        const a = await editorOn(server);
        const b = await editorOn(server);
        const door = byName((await ask(b.harnessed, {op: "listEntities"})).entities, "Door")!;
        b.workspace.select([door.entity]);

        await a.workspace.createEmpty(null);
        expect(await a.workspace.scenes.save()).toBe(true);

        expect(await waitUntil(() => b.workspace.status.text.startsWith("Reloaded"))).toBe(true);
        expect(await entityNames(b.harnessed)).toEqual(["Level", "Door", DEFAULT_ENTITY_NAME]);
        const reloadedDoor = byName((await ask(b.harnessed, {op: "listEntities"})).entities, "Door")!;
        expect(b.workspace.selection).toEqual([reloadedDoor.entity]);
        expect(b.workspace.scenes.activeTab.dirty).toBe(false);

        await flush(a);
        expect(a.workspace.undo.canUndo).toBe(true);
        expect(a.workspace.status.text.startsWith("Reloaded")).toBe(false);
        expect(a.prompts.askedTitles).toEqual([]);
    });

    test("B's selection follows the entity's record id through A's rename, and the file keeps that id", async () => {
        const server = sharedProject();
        const a = await editorOn(server);
        const b = await editorOn(server);
        const door = byName((await ask(b.harnessed, {op: "listEntities"})).entities, "Door")!;
        expect(door.recordId).toBe(2);
        b.workspace.select([door.entity]);

        await renameDoor(a, RENAMED_BY_A);
        expect(await a.workspace.scenes.save()).toBe(true);

        expect(await waitUntil(() => b.workspace.status.text.startsWith("Reloaded"))).toBe(true);
        const renamed = byName((await ask(b.harnessed, {op: "listEntities"})).entities, RENAMED_BY_A)!;
        expect(renamed.recordId).toBe(2);
        expect(b.workspace.selection).toEqual([renamed.entity]);
        expect(parseSceneDocument(server.text(LEVEL_PATH)!).entities.map(record => [record.name, record.id])).toEqual([["Level", 1], [RENAMED_BY_A, 2]]);
    });

    test("A's save leaves B's unsaved edits alone with a warning, and B's stale save then asks; Cancel writes nothing, Overwrite writes B's", async () => {
        const server = sharedProject();
        const a = await editorOn(server);
        const b = await editorOn(server);
        await renameDoor(b, RENAMED_BY_B);

        await a.workspace.createEmpty(null);
        expect(await a.workspace.scenes.save()).toBe(true);
        expect(await waitUntil(() => b.workspace.status.level === "warn" && b.workspace.status.text.includes("changed on disk"))).toBe(true);
        expect(await entityNames(b.harnessed)).toEqual(["Level", RENAMED_BY_B]);

        choosing(b, undefined);
        expect(await b.workspace.scenes.save()).toBe(false);
        expect(b.prompts.askedTitles).toEqual([FILE_CONFLICT_TITLE]);
        expect(savedNames(server)).toEqual(["Level", "Door", DEFAULT_ENTITY_NAME]);
        expect(b.workspace.scenes.activeTab.dirty).toBe(true);

        choosing(b, "overwrite");
        expect(await b.workspace.scenes.save()).toBe(true);
        expect(savedNames(server)).toEqual(["Level", RENAMED_BY_B]);
        expect(b.workspace.scenes.activeTab.dirty).toBe(false);
    });

    test("Reload theirs on a stale save drops B's edits for the file on disk", async () => {
        const server = sharedProject();
        const a = await editorOn(server);
        const b = await editorOn(server);
        await renameDoor(b, RENAMED_BY_B);
        await a.workspace.createEmpty(null);
        expect(await a.workspace.scenes.save()).toBe(true);

        choosing(b, "reload");
        expect(await b.workspace.scenes.save()).toBe(false);
        expect(await entityNames(b.harnessed)).toEqual(["Level", "Door", DEFAULT_ENTITY_NAME]);
        expect(b.workspace.scenes.activeTab.dirty).toBe(false);
        expect(savedNames(server)).toEqual(["Level", "Door", DEFAULT_ENTITY_NAME]);

        await renameDoor(b, RENAMED_BY_B);
        expect(await b.workspace.scenes.save()).toBe(true);
        expect(b.prompts.askedTitles).toEqual([FILE_CONFLICT_TITLE]);
        expect(savedNames(server)).toEqual(["Level", RENAMED_BY_B, DEFAULT_ENTITY_NAME]);
    });
});
