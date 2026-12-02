import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import type {ProjectEntry, ProjectFileSystem} from "../project/projectFileSystem";
import type {EditorClient} from "./editorClient";
import type {EditorSession} from "./editorSession";
import {EditorWorkspace} from "./editorWorkspace";
import {noPreviewAudioContext} from "./audioClipPreview";
import {RecordingEditorPrompts} from "./editorWorkspaceTestHarness";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {RECENT_SCENES_STORAGE_KEY, withRecentScene} from "./recentScenes";

const PROJECT_NAME = "Workspace fixture";
const ROOT_LABEL = "fixture-root";
const NO_START_SCENE = null;
const NO_PROJECT_ENTRIES: readonly ProjectEntry[] = [];
const DATA_ASSET_TYPE = "EnemyStats";
const RECENT_SCENE_PATH = "scenes/level.scene.json";
const MOVE_3D_SNAP_STEP = 0.5;
const SNAP_ENABLED = true;
const STATS_SHOWN = true;

function session(): EditorSession {
    const client = {request: () => new Promise(() => undefined), close: () => undefined} as unknown as EditorClient;
    const files = {rootLabel: ROOT_LABEL, list: () => Promise.resolve(NO_PROJECT_ENTRIES)} as unknown as ProjectFileSystem;
    return {client, events: {onEvent: () => () => undefined}, files, project: {name: PROJECT_NAME, startScene: NO_START_SCENE}};
}

const workspaces: EditorWorkspace[] = [];

afterEach(() => {
    for (const workspace of workspaces.splice(0)) workspace.stop();
});

function workspaceOver(storage: MemoryEditorStorage, prompts: RecordingEditorPrompts = new RecordingEditorPrompts()): EditorWorkspace {
    const workspace = new EditorWorkspace(session(), {storage, prompts, createPreviewAudioContext: noPreviewAudioContext});
    workspaces.push(workspace);
    return workspace;
}

describe("editor workspace services", () => {
    test("snap, handle and Game view preferences written by one workspace are read back by the next over the same storage", () => {
        const storage = new MemoryEditorStorage();
        const first = workspaceOver(storage);
        first.setSnapStep({kind: "move3d", step: MOVE_3D_SNAP_STEP});
        first.setSnapEnabled(SNAP_ENABLED);
        first.setHandleModes({position: "pivot", rotation: "local"});
        first.setGameViewOption({option: "stats", enabled: STATS_SHOWN});

        const second = workspaceOver(storage);
        expect(second.snapSteps).toEqual(first.snapSteps);
        expect(second.snapSteps.move3d).toBe(MOVE_3D_SNAP_STEP);
        expect(second.snapEnabled).toBe(SNAP_ENABLED);
        expect(second.handleModes).toEqual({position: "pivot", rotation: "local"});
        expect(second.gameViewOptions.stats).toBe(STATS_SHOWN);
    });

    test("recent scenes are read from and cleared in the injected storage", () => {
        const storage = new MemoryEditorStorage();
        const workspace = workspaceOver(storage);
        storage.write(RECENT_SCENES_STORAGE_KEY, withRecentScene(null, workspace.scenes.projectKey(), RECENT_SCENE_PATH));
        expect(workspace.scenes.recentScenes()).toEqual([RECENT_SCENE_PATH]);

        workspace.scenes.clearRecentScenes();
        expect(workspace.scenes.recentScenes()).toEqual([]);
    });

    test("creating a data asset asks for its path through the injected prompts and stops when the prompt is cancelled", async () => {
        const prompts = new RecordingEditorPrompts();
        const workspace = workspaceOver(new MemoryEditorStorage(), prompts);

        expect(await workspace.askAndCreateDataAsset(DATA_ASSET_TYPE)).toBeUndefined();
        expect(prompts.askedTitles).toEqual([`New ${DATA_ASSET_TYPE} data asset`]);
    });
});
