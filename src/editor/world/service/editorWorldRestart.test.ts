import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {editorSessionOf} from "../../model/editorSession";
import type {EditorSession, EntityRemap} from "../../model/editorSession";
import {memoryWorkspaceServices} from "../../model/editorWorkspaceTestHarness";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {reloadIntoSession} from "../../model/hotReload";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {ProjectWorldWorkspace} from "../../model/projectWorldWorkspace";
import {ask, byName, disposeEditorWorlds, editorWorld, entityNames, eventsOf, LEVEL_PATH, LEVEL_TEXT, OTHER_PATH, placed, savedSceneText} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const PROJECT = {name: "Game", startScene: LEVEL_PATH};
const OTHER_TEXT = savedSceneText(placed("Other", 0));
const PREFAB_PATH = "prefabs/enemy.prefab.json";
const PREFAB_TEXT = savedSceneText(placed("Enemy", 0));
const NOTHING_CARRIED_OVER: EntityRemap = new Map();

const hosts: ProjectWorldWorkspace[] = [];

afterEach(() => {
    for (const host of hosts.splice(0)) host.dispose();
    disposeEditorWorlds();
});

interface Editor {
    readonly host: ProjectWorldWorkspace;
    readonly workspace: EditorWorkspace;
    readonly files: MemoryProjectTree;
    readonly first: Harnessed;
}

function sessionOver(harnessed: Harnessed, files: MemoryProjectTree): EditorSession {
    return editorSessionOf({client: harnessed.client, events: eventsOf(harnessed)}, {files, project: PROJECT});
}

async function openedEditor(): Promise<Editor> {
    const files = new MemoryProjectTree();
    await files.write(LEVEL_PATH, LEVEL_TEXT);
    await files.write(OTHER_PATH, OTHER_TEXT);
    await files.write(PREFAB_PATH, PREFAB_TEXT);
    const host = new ProjectWorldWorkspace(memoryWorkspaceServices()), first = editorWorld();
    hosts.push(host);
    await host.sessionChanged("started", sessionOver(first, files), NOTHING_CARRIED_OVER);
    return {host, workspace: host.workspace!, files, first};
}

async function worldShowingItsStartScene(): Promise<Harnessed> {
    const harnessed = editorWorld();
    await ask(harnessed, {op: "loadScene", sceneText: LEVEL_TEXT, path: LEVEL_PATH});
    return harnessed;
}

async function rename(workspace: EditorWorkspace, world: Harnessed, from: string, to: string): Promise<void> {
    const {entities} = await ask(world, {op: "listEntities"});
    await workspace.rename(byName(entities, from)!.entity, to);
}

function labels({scenes}: EditorWorkspace): string[] {
    return scenes.tabs.tabs.map(tab => tab === scenes.activeTab ? `[${tab.label}]` : tab.label);
}

function warnings({consoleLog}: EditorWorkspace): string[] {
    return consoleLog.entries.filter(entry => entry.level !== "info").map(entry => entry.text);
}

test("a hot reload that carried the scene over still saves it", async () => {
    const {host, workspace, files, first} = await openedEditor();
    await rename(workspace, first, "Level", "Changed");
    const second = editorWorld(), {session, remap} = await reloadIntoSession(first.client, () => Promise.resolve({client: second.client, dispose: () => undefined}));
    expect(session.client).toBe(second.client);
    await host.sessionChanged("reloaded", sessionOver(second, files), remap);
    expect([labels(workspace), await workspace.scenes.save()]).toEqual([["[level *]"], true]);
    expect(files.text(LEVEL_PATH)?.includes("Changed")).toBe(true);
});

test("a tab shown while the reloaded game was starting is not saved with the scene of the tab before", async () => {
    const {host, workspace, files, first} = await openedEditor();
    await workspace.scenes.openScene(OTHER_PATH);
    await rename(workspace, first, "Other", "Changed");
    const second = editorWorld(), {remap} = await reloadIntoSession(first.client, async () => {
        await workspace.scenes.activate(workspace.scenes.tabs.tabs[0]);
        return {client: second.client, dispose: () => undefined};
    });
    await host.sessionChanged("reloaded", sessionOver(second, files), remap);
    await workspace.scenes.save();
    expect([await entityNames(second), labels(workspace), files.text(LEVEL_PATH) === LEVEL_TEXT, files.text(OTHER_PATH) === OTHER_TEXT]).toEqual([["Level", "Door"], ["[level]", "other *"], true, true]);
    await workspace.scenes.activate(workspace.scenes.tabs.tabs[1]);
    expect(await entityNames(second)).toEqual(["Changed"]);
});

test("an edit made while the reloaded game was starting is in it, and can be undone", async () => {
    const {host, workspace, files, first} = await openedEditor();
    const second = editorWorld(), {remap} = await reloadIntoSession(first.client, async () => {
        await rename(workspace, first, "Level", "Changed");
        return {client: second.client, dispose: () => undefined};
    });
    await host.sessionChanged("reloaded", sessionOver(second, files), remap);
    expect([await entityNames(second), labels(workspace)]).toEqual([["Changed", "Door"], ["[level *]"]]);
    await workspace.undoLast();
    expect(await entityNames(second)).toEqual(["Level", "Door"]);
});

describe("a world that starts again after the game stopped", () => {
    test("the shown tab's scene is opened in it from its file, its lost changes are named, and saving writes that scene", async () => {
        const {host, workspace, files, first} = await openedEditor();
        await workspace.scenes.openScene(OTHER_PATH);
        await rename(workspace, first, "Other", "Changed");
        const second = await worldShowingItsStartScene();
        await host.sessionChanged("stopped", undefined, NOTHING_CARRIED_OVER);
        await host.sessionChanged("started", sessionOver(second, files), NOTHING_CARRIED_OVER);
        expect([await entityNames(second), labels(workspace), workspace.undo.canUndo]).toEqual([["Other"], ["level", "[other]"], false]);
        expect(warnings(workspace).filter(text => text.includes(OTHER_PATH)).length).toBe(1);
        await rename(workspace, second, "Other", "Changed again");
        expect(await workspace.scenes.save()).toBe(true);
        expect([files.text(OTHER_PATH)?.includes("Changed again"), files.text(LEVEL_PATH)]).toEqual([true, LEVEL_TEXT]);
    });

    test("a save asked for before the scene is open in it is refused and leaves the file as it was", async () => {
        const {host, workspace, files, first} = await openedEditor();
        await workspace.scenes.openScene(OTHER_PATH);
        await rename(workspace, first, "Other", "Changed");
        const second = await worldShowingItsStartScene();
        const restarting = host.sessionChanged("started", sessionOver(second, files), NOTHING_CARRIED_OVER);
        await Promise.resolve();
        const saved = await workspace.scenes.save();
        expect([saved, files.text(OTHER_PATH)]).toEqual([false, OTHER_TEXT]);
        await restarting;
        expect(warnings(workspace).some(text => text.includes("was not saved"))).toBe(true);
    });

    test("switching tabs before the scene is open in it neither keeps the start scene under that tab nor loses the other tab", async () => {
        const {host, workspace, files} = await openedEditor();
        await workspace.scenes.openScene(OTHER_PATH);
        const [level, other] = workspace.scenes.tabs.tabs, second = await worldShowingItsStartScene();
        const restarting = host.sessionChanged("started", sessionOver(second, files), NOTHING_CARRIED_OVER);
        await Promise.resolve();
        await workspace.scenes.activate(level);
        await restarting;
        await workspace.scenes.activate(other);
        expect([await entityNames(second), labels(workspace)]).toEqual([["Other"], ["level", "[other]"]]);
        await workspace.scenes.activate(level);
        expect([await entityNames(second), files.text(OTHER_PATH), files.text(LEVEL_PATH)]).toEqual([["Level", "Door"], OTHER_TEXT, LEVEL_TEXT]);
    });

    test("the other tabs keep their changes", async () => {
        const {host, workspace, files, first} = await openedEditor();
        await rename(workspace, first, "Level", "Changed level");
        await workspace.scenes.openPrefab(PREFAB_PATH);
        const second = await worldShowingItsStartScene();
        await host.sessionChanged("started", sessionOver(second, files), NOTHING_CARRIED_OVER);
        expect([await entityNames(second), labels(workspace)]).toEqual([["Enemy"], ["level *", "[enemy]"]]);
        await workspace.scenes.activate(workspace.scenes.tabs.tabs[0]);
        expect((await entityNames(second)).includes("Changed level")).toBe(true);
        await workspace.undoLast();
        expect((await entityNames(second)).includes("Level")).toBe(true);
    });

    test("a tab of several scenes comes back with its active and its unloaded scene; a scene without a file is gone", async () => {
        const {host, workspace, files} = await openedEditor();
        await files.write("scenes/third.scene.json", savedSceneText(placed("Third", 0)));
        await workspace.scenes.openSceneAdditive(OTHER_PATH);
        await workspace.scenes.openSceneAdditive("scenes/third.scene.json");
        await workspace.scenes.setActiveScene(workspace.scenes.activeTab.scenes[1]);
        await workspace.scenes.unloadScene(workspace.scenes.activeTab.scenes[2], false);
        const second = await worldShowingItsStartScene();
        await host.sessionChanged("started", sessionOver(second, files), NOTHING_CARRIED_OVER);
        expect(workspace.scenes.activeTab.scenes.map(({path, loaded}) => [path, loaded])).toEqual([[LEVEL_PATH, true], [OTHER_PATH, true], ["scenes/third.scene.json", false]]);
        expect([(await entityNames(second)).sort(), workspace.scenes.activeEntry()?.path]).toEqual([["Door", "Level", "Other"], OTHER_PATH]);
        await workspace.scenes.newScene();
        await workspace.createEmpty(null);
        const third = await worldShowingItsStartScene();
        await host.sessionChanged("started", sessionOver(third, files), NOTHING_CARRIED_OVER);
        expect([await entityNames(third), labels(workspace)]).toEqual([[], ["level", "[Untitled]"]]);
    });

    test("a game that stopped during play is shown in edit mode", async () => {
        const {host, workspace, files} = await openedEditor();
        workspace.applyServiceState({mode: "play"});
        await host.sessionChanged("started", sessionOver(await worldShowingItsStartScene(), files), NOTHING_CARRIED_OVER);
        expect(workspace.mode).toBe("edit");
        expect(await workspace.scenes.save()).toBe(true);
    });
});
