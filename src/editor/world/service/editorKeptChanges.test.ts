import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../../engine/scene";
import type {EditorSession} from "../../model/editorSession";
import {EditorWorkspace} from "../../model/editorWorkspace";
import {memoryWorkspaceServices, RecordingEditorPrompts} from "../../model/editorWorkspaceTestHarness";
import {FILE_CONFLICT_TITLE} from "../../model/fileConflicts";
import {keepChanges, restoreKeptChanges} from "../../model/keptChanges";
import {MemoryEditorStorage} from "../../model/memoryEditorStorage";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {ask, byName, disposeEditorWorlds, editorWorld} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const LEVEL_PATH = "scenes/level.scene.json";
const OTHER_PATH = "scenes/other.scene.json";
const PREFAB_PATH = "prefabs/enemy.prefab.json";
const PROJECT = {name: "Game", startScene: LEVEL_PATH};
const NO_EVENTS = {onEvent: () => () => undefined};
const NO_OTHER_DOCUMENTS = {blueprints: undefined, dataAssets: undefined, settings: undefined, openSettings: () => undefined};

function sceneText(name: string): string {
    return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [{id: 1, name, enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}}]});
}

interface Page {
    readonly harnessed: Harnessed;
    readonly workspace: EditorWorkspace;
    readonly prompts: RecordingEditorPrompts;
}

const opened: EditorWorkspace[] = [];

afterEach(() => {
    for (const workspace of opened.splice(0)) workspace.stop();
    disposeEditorWorlds();
});

class Project {
    public readonly files = new MemoryProjectTree();
    public readonly storage = new MemoryEditorStorage();

    public async written(): Promise<this> {
        await this.files.write(PROJECT_MANIFEST_FILE, JSON.stringify(PROJECT));
        await this.files.write(LEVEL_PATH, sceneText("Level"));
        await this.files.write(OTHER_PATH, sceneText("Other"));
        await this.files.write(PREFAB_PATH, sceneText("Enemy"));
        return this;
    }

    public async opened(): Promise<Page> {
        const harnessed = editorWorld(), prompts = new RecordingEditorPrompts();
        const session: EditorSession = {client: harnessed.client, events: NO_EVENTS, files: this.files, project: PROJECT};
        const workspace = new EditorWorkspace(session, {...memoryWorkspaceServices(), storage: this.storage, prompts});
        opened.push(workspace);
        await workspace.loadSchemas();
        await workspace.scenes.openStartScene();
        return {harnessed, workspace, prompts};
    }

    public async reloaded({workspace}: Page): Promise<Page> {
        await keepChanges({workspace, ...NO_OTHER_DOCUMENTS}, this.storage);
        const page = await this.opened();
        await restoreKeptChanges({workspace: page.workspace, ...NO_OTHER_DOCUMENTS}, this.storage);
        return page;
    }
}

async function names({harnessed}: Page): Promise<string[]> {
    return (await ask(harnessed, {op: "listEntities"})).entities.map(entity => entity.name ?? "").sort();
}

async function rename(page: Page, from: string, to: string): Promise<void> {
    const {entities} = await ask(page.harnessed, {op: "listEntities"});
    await page.workspace.rename(byName(entities, from)!.entity, to);
}

function labels({workspace}: Page): string[] {
    return workspace.scenes.tabs.tabs.map(tab => tab === workspace.scenes.activeTab ? `[${tab.label}]` : tab.label);
}

describe("unsaved scene changes kept for a reload of the page", () => {
    test("a changed scene is changed again once the project is reopened, saves over its file without asking and is kept no longer", async () => {
        const project = await new Project().written(), before = await project.opened();
        await rename(before, "Level", "Changed");
        const after = await project.reloaded(before);
        expect([await names(after), labels(after), project.files.text(LEVEL_PATH)]).toEqual([["Changed"], ["[level *]"], sceneText("Level")]);
        expect(await after.workspace.scenes.save()).toBe(true);
        expect([labels(after), after.prompts.askedTitles, project.files.text(LEVEL_PATH)?.includes("Changed")]).toEqual([["[level]"], [], true]);
        const reopened = await project.reloaded(after);
        expect([await names(reopened), labels(reopened)]).toEqual([["Changed"], ["[level]"]]);
    });

    test("every changed tab comes back, untitled scenes and prefabs too, with the shown one shown; an unchanged tab does not", async () => {
        const project = await new Project().written(), before = await project.opened(), {scenes} = before.workspace;
        await scenes.newScene();
        await before.workspace.createEmpty(null);
        await scenes.openPrefab(PREFAB_PATH);
        await rename(before, "Enemy", "Boss");
        await scenes.openScene(OTHER_PATH);
        await scenes.activate(scenes.tabs.tabs[1]);
        expect(labels(before)).toEqual(["level", "[Untitled *]", "enemy *", "other"]);
        const untitled = await names(before), after = await project.reloaded(before);
        expect([labels(after), await names(after)]).toEqual([["level", "[Untitled *]", "enemy *"], untitled]);
        await after.workspace.scenes.activate(after.workspace.scenes.tabs.tabs[2]);
        expect([await names(after), after.workspace.scenes.activeTab.kind]).toEqual([["Boss"], "prefab"]);
    });

    test("a tab of several scenes comes back whole, with its active scene, its unchanged scene and its unloaded one", async () => {
        const project = await new Project().written();
        await project.files.write("scenes/third.scene.json", sceneText("Third"));
        const before = await project.opened(), {scenes} = before.workspace;
        await scenes.openSceneAdditive(OTHER_PATH);
        await scenes.openSceneAdditive("scenes/third.scene.json");
        await rename(before, "Other", "Changed");
        await scenes.setActiveScene(scenes.activeTab.scenes[1]);
        await scenes.unloadScene(scenes.activeTab.scenes[2], false);
        const after = await project.reloaded(before), tab = after.workspace.scenes.activeTab;
        expect(tab.scenes.map(({path, loaded, dirty}) => [path, loaded, dirty])).toEqual([[LEVEL_PATH, true, false], [OTHER_PATH, true, true], ["scenes/third.scene.json", false, false]]);
        expect([await names(after), after.workspace.scenes.activeEntry()?.path]).toEqual([["Changed", "Level"], OTHER_PATH]);
    });

    test("undoing a further change after the reload keeps the mark, for the scene still differs from its file", async () => {
        const project = await new Project().written(), before = await project.opened();
        await rename(before, "Level", "Changed");
        const after = await project.reloaded(before);
        await rename(after, "Changed", "Level");
        await after.workspace.undoLast();
        expect([await names(after), labels(after)]).toEqual([["Changed"], ["[level *]"]]);
    });

    test("a file changed on disk in between is not overwritten without asking", async () => {
        const project = await new Project().written(), before = await project.opened();
        await rename(before, "Level", "Changed");
        await keepChanges({workspace: before.workspace, ...NO_OTHER_DOCUMENTS}, project.storage);
        await project.files.write(LEVEL_PATH, sceneText("Theirs"));
        const after = await project.opened();
        await restoreKeptChanges({workspace: after.workspace, ...NO_OTHER_DOCUMENTS}, project.storage);
        expect([await names(after), labels(after)]).toEqual([["Changed"], ["[level *]"]]);
        expect(await after.workspace.scenes.save()).toBe(false);
        expect([after.prompts.askedTitles, project.files.text(LEVEL_PATH)]).toEqual([[FILE_CONFLICT_TITLE], sceneText("Theirs")]);
    });

    test("a changed scene whose file is gone comes back untitled", async () => {
        const project = await new Project().written(), before = await project.opened();
        await before.workspace.scenes.openScene(OTHER_PATH);
        await rename(before, "Other", "Changed");
        await keepChanges({workspace: before.workspace, ...NO_OTHER_DOCUMENTS}, project.storage);
        await project.files.remove(OTHER_PATH);
        const after = await project.opened();
        await restoreKeptChanges({workspace: after.workspace, ...NO_OTHER_DOCUMENTS}, project.storage);
        expect([labels(after), await names(after)]).toEqual([["level", "[Untitled *]"], ["Changed"]]);
    });
});
